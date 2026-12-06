# M17 Stage 2D-A — Minimal Production Acceptance

**Preconditions:** Full `pnpm check` PASS on the user's complete workspace; Git pushed to the approved release branch; Railway API/Worker healthy; migration `0029_creator_private_knowledge.sql` applied successfully; frontend deployed. Do **not** run the production migration from a laptop. No wallet or mainnet execution should be involved.

## First: no-credit checks

1. Open `Create → My Creations → PegWatch → Review & Test → Private Knowledge`. Old PegWatch scenarios, six methodology entries and existing version history should still appear unchanged.
2. Make a small local `pegwatch-reference.md` containing `# PegWatch reference` and a unique harmless sentence such as `For hypothetical USDC illiquid-pool observations, compare liquid venue depth and timestamps before a broader depeg conclusion.` Do **not** upload secret strategies for the initial test.
3. Upload it once. Expect the document listed as **Not in latest release** and **not selected**, without any research Job, Worker installation, new version, or credit charge. Confirm owner-only Preview. Attempt an unsupported `.pdf` upload: it must be rejected without saving.
4. Select the new reference. Confirm it is **unreleased**, and the latest Worker version did not change. Reload the page; selection should persist.
5. Click **Release selected knowledge as new version** once. Confirm a new Worker version was created, the reference is now **Included in latest release**, previous scenario history is intact and the *installed* PegWatch version was not silently updated. The new version may remain a draft until the creator explicitly uses it privately. Update the installed Worker through the existing explicit control after reviewing the version.
6. Deselect the reference *without* releasing another version. Reload. The selection should change but the previously released version binding and the already pinned installed Worker must not change. Re-select and save only if needed for later releases.

## Optional: one new-credit runtime check

Use the explicitly updated **PegWatch** Worker conversation (not general Crypto Researcher) or one actual pinned Scenario Test. Prompt: `Using my private PegWatch reference, what extra evidence is needed when a hypothetical USDC price is $0.96 in one illiquid pool and deeper venues show $0.998? Please cite the supplied knowledge excerpt label if relevant. This is hypothetical.`

Expected after completed research:

- Lead Worker is **PegWatch** and the Worker version pin matches the private installed version containing the document.
- Job Activity says **Private knowledge supplied to research** with bounded excerpt/document counts if the retrieval found matching terms. This event appears only **after** a completed model call.
- The completed model-run manifest contains only redacted private-knowledge IDs/hashes and no text, and does not claim independent source verification.
- The Worker's answer may reference `[K1]`; that label is creator-source traceability, not a verified web citation or proof that the methodology was followed.
- No transaction, signature, Routine or additional authority was created.

**If the Job shows no private-knowledge event:** check the actual pinned Worker version, whether the reference was bound to that release, and whether the research query matches any terms from the document. No new Job is required merely to inspect release metadata. Do not claim 2D-A runtime accepted until the actual bound-version and model-run evidence are verified.

**Known limits:** private TXT/MD only, 128 KiB per file, 20 stored per Worker, 8 selected per release, at most 5 excerpts/5,000 characters injected, owner-only runtime. PDF/DOCX, deletion/revocation and automatic teach-from-document are not part of this candidate.
