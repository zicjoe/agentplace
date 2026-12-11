interface CatalogEntry {
  id: string;
  lifecycleStatus: string;
  purpose: string;
  effect: string;
}

// Conservative first profile: only clearly read-only, unbound fresh DeFi
// investigations. All canonical IDs remain discoverable; no eligibility or
// permission decision is made here. Ambiguous requests keep the full catalog.
export function managerCapabilityContext(request: string, entries: readonly CatalogEntry[], options: { fresh: boolean; bound: boolean; priorInstruction: boolean }): { text: string; profile: string; detailedIds: string[]; discoveryIds: string[] } {
  const full = () => ({ text: entries.map(c => `${c.id} [${c.lifecycleStatus}] — ${c.purpose}`).join('\n'), profile: 'full_catalog', detailedIds: entries.map(c => c.id), discoveryIds: [] });
  const narrowTvl = /^what is (?:the )?(?:current |latest )?(?:tvl|total value locked) (?:of|for) ([a-z0-9][a-z0-9 -]{1,60}) on (arbitrum|base|ethereum|bnb|solana)\??$/i.test(request.trim());
  const scopedDefi = /\b(?:compare|investigate|research|explain|assess)\b/i.test(request) && /\b(?:lending|liquidity provision|liquidity pool|supply apy|stablecoin yields?)\b/i.test(request);
  if (!options.fresh || options.bound || options.priorInstruction || (!narrowTvl && !scopedDefi)) return full();
  const stripped = request.replace(/\b(?:do not|don't|never)\s+execute\s+(?:any\s+)?transactions?\b/gi, '');
  if (/\b(?:wallet|portfolio|my balance|transfer|send|sign|swap|bridge|execute|withdraw my|create|install|hire|worker|routine|workflow|perps?|prediction|smart money|holder|deployer|tax)\b/i.test(stripped)) return full();
  const detailed = entries.filter(c => c.effect === 'read' && /^(?:protocol\.|stablecoin\.|research\.|token\.identity\.|token\.security\.|token\.market\.)/.test(c.id));
  const ids = new Set(detailed.map(c => c.id));
  const discovery = entries.filter(c => !ids.has(c.id));
  if (!detailed.length || !discovery.length) return full();
  return { profile: 'defi_read_discovery', detailedIds: detailed.map(c => c.id), discoveryIds: discovery.map(c => c.id), text: [
    'Relevant capability descriptions (advisory shortlist, not authorization):',
    ...detailed.map(c => `${c.id} [${c.lifecycleStatus}] — ${c.purpose}`),
    'Other known canonical capability IDs (discovery inventory; may be proposed if materially relevant; Router validates all):',
    ...discovery.map(c => `${c.id} [${c.lifecycleStatus}]`),
  ].join('\n') };
}
