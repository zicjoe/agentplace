import {useCallback,useEffect,useRef,useState} from 'react';
import {fetchCreatorKnowledge,selectCreatorKnowledge,uploadCreatorKnowledge,previewCreatorKnowledge,type CreatorKnowledgeLibrary as KnowledgeLibrary} from '../platform/creatorApi';

const MAX_BYTES=128*1024;
const DEFAULT:KnowledgeLibrary={documents:[],latestVersionId:null,releasedDocumentIds:[]};

/** Owner-facing knowledge controls inside the existing Builder Review & Test.
 * Upload, selection and release are distinct explicit actions. */
export function CreatorKnowledgeLibrary({workerId,onRelease,disabled=false,acquireOperation,releaseOperation}:{workerId:string;onRelease:()=>Promise<void>;disabled?:boolean;acquireOperation?:()=>boolean;releaseOperation?:()=>void}){
  const [library,setLibrary]=useState<KnowledgeLibrary>(DEFAULT);
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');
  const [preview,setPreview]=useState<{documentId:string;text:string;truncated:boolean}|null>(null);
  const inputRef=useRef<HTMLInputElement>(null);
  const mounted=useRef(true);
  const refresh=useCallback(async()=>{const state=await fetchCreatorKnowledge(workerId);if(mounted.current)setLibrary(state);},[workerId]);
  useEffect(()=>{mounted.current=true;void refresh().catch((error:unknown)=>setNotice(error instanceof Error?error.message:'Could not load private knowledge.'));return()=>{mounted.current=false;};},[refresh]);
  const selectedIds=library.documents.filter(doc=>doc.selected).map(doc=>doc.id).sort();
  const releasedIds=[...library.releasedDocumentIds].sort();
  const needsRelease=JSON.stringify(selectedIds)!==JSON.stringify(releasedIds);
  async function upload(file:File|undefined){
    if(!file)return;
    if(!/\.(txt|md)$/i.test(file.name)){setNotice('Only .txt and .md are accepted in Stage 2D-A. PDF/DOCX extraction is not enabled.');return;}
    if(!file.size||file.size>MAX_BYTES){setNotice('Maximum supported text document size is 128 KiB. No content was uploaded.');return;}
    if(disabled||busy||(acquireOperation&&!acquireOperation()))return;
    setBusy(true);setNotice('');
    try{
      const buffer=await file.arrayBuffer();
      const content=new TextDecoder('utf-8',{fatal:true}).decode(buffer);
      await uploadCreatorKnowledge(workerId,file.name,content);
      await refresh();setNotice('Document saved privately. Select it for a future release; nothing changed in your installed Worker.');
    }catch(error){setNotice(error instanceof Error?error.message:'Upload failed without saving.');}
    finally{releaseOperation?.();setBusy(false);if(inputRef.current)inputRef.current.value='';}
  }
  async function toggle(documentId:string,selected:boolean){
    const next=selected?selectedIds.filter(id=>id!==documentId):[...selectedIds,documentId];
    if(next.length>8){setNotice('Select at most eight private documents per release.');return;}
    if(disabled||busy||(acquireOperation&&!acquireOperation()))return;
    setBusy(true);setNotice('');
    try{setLibrary(await selectCreatorKnowledge(workerId,next));setNotice('Selection staged. Release a new version to make it available at runtime.');}
    catch(error){setNotice(error instanceof Error?error.message:'Could not update selection.');}
    finally{releaseOperation?.();setBusy(false);}
  }
  async function showPreview(documentId:string){
    if(preview?.documentId===documentId){setPreview(null);return;}
    if(disabled||busy||(acquireOperation&&!acquireOperation()))return;
    setBusy(true);setNotice('');
    try{const result=await previewCreatorKnowledge(workerId,documentId);setPreview({documentId:result.documentId,text:result.preview,truncated:result.truncated});}
    catch(error){setNotice(error instanceof Error?error.message:'Cannot preview this document.');}
    finally{releaseOperation?.();setBusy(false);}
  }
  async function release(){
    if(!needsRelease)return;
    if(disabled||busy||(acquireOperation&&!acquireOperation()))return;
    setBusy(true);setNotice('');
    try{await onRelease();await refresh();setNotice('New Worker version released with the selected knowledge. Installed Workers keep their old version until explicitly updated.');}
    catch(error){setNotice(error instanceof Error?error.message:'Could not release a new version.');}
    finally{releaseOperation?.();setBusy(false);}
  }
  return <fieldset disabled={disabled} className="rounded-2xl border border-border bg-panel p-4 space-y-3" aria-label="Private Knowledge Library">
    <div className="flex items-start justify-between gap-3">
      <div><h3 className="font-semibold text-sm text-text">Private Knowledge</h3>
        <p className="text-xs text-text-muted mt-1 leading-relaxed">Upload references for this Worker. Files remain private, and only explicitly selected documents are included in a newly released version.</p></div>
      <button type="button" disabled={busy} onClick={()=>void refresh().catch((error:unknown)=>setNotice(error instanceof Error?error.message:'Refresh failed.'))} className="text-xs border rounded-lg border-border px-2 py-1 text-text-sub">Refresh</button>
    </div>
    <div className="flex flex-wrap items-center gap-2">
      <input ref={inputRef} type="file" accept=".txt,.md,text/plain,text/markdown" disabled={busy||library.documents.length>=20} aria-label="Choose private text or Markdown document" onChange={(event)=>void upload(event.currentTarget.files?.[0])} className="block text-xs text-text-sub max-w-full file:mr-3 file:rounded-lg file:border file:border-border file:bg-panel-raised file:px-3 file:py-2 file:text-text" />
      <span className="text-[11px] text-text-dim">TXT / MD · 128 KiB each · 20 files max · 8 selected</span>
    </div>
    {library.documents.length===0?<p className="text-xs text-text-muted">No private documents saved yet.</p>:
      <ul className="space-y-1.5">{library.documents.map(doc=><li key={doc.id} className="flex items-start gap-3 rounded-xl border border-border-dim p-3">
        <input type="checkbox" disabled={busy} checked={doc.selected} onChange={()=>void toggle(doc.id,doc.selected)} aria-label={`Select ${doc.filename} for next Worker version`} className="mt-1" />
        <div className="min-w-0 flex-1"><p className="text-xs text-text font-medium break-words">{doc.filename}</p>
          <p className="mt-0.5 text-[11px] text-text-muted">{doc.chunkCount} excerpts · {(doc.byteLength/1024).toFixed(1)} KiB · {doc.released?'Included in latest release':'Not in latest release'}</p>
          <button type="button" disabled={busy} onClick={()=>void showPreview(doc.id)} className="text-[11px] text-primary underline underline-offset-2 mt-1">{preview?.documentId===doc.id?'Hide preview':'Preview private excerpts'}</button>
          {preview?.documentId===doc.id&&<div className="mt-2 rounded-lg border border-border-dim bg-panel-raised p-2"><p className="text-[10px] text-text-muted mb-1">Private preview {preview.truncated?'· First excerpts only':''}</p><pre className="text-xs text-text-sub whitespace-pre-wrap break-words max-h-52 overflow-auto font-sans">{preview.text}</pre></div>}
        </div>
      </li>)}</ul>}
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-[11px] text-text-muted">Selected {selectedIds.length}/8 · Latest released {releasedIds.length} · {needsRelease?'Unreleased selection':'Selection matches latest release'}</p>
      <button type="button" disabled={busy||!needsRelease} onClick={()=>void release()} className="px-3 py-2 rounded-lg border border-primary/40 bg-primary/10 text-xs font-medium text-text disabled:opacity-40">Release selected knowledge as new version</button>
    </div>
    {notice&&<p role="status" className="text-xs text-text-sub break-words">{notice}</p>}
    <p className="text-[11px] text-text-dim leading-relaxed">Text/Markdown only for now. Do not upload private keys, recovery phrases, credentials, or sensitive documents: deletion controls are not available in this stage. Uploaded text is private database content, not end-to-end encrypted. Nothing here installs a Worker, enables trading, starts a Routine, or grants wallet authority. Public marketplace jobs cannot read private creator uploads.</p>
  </fieldset>;
}
