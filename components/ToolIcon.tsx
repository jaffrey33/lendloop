// Tool silhouettes from the mock, used as <svg><use href="#t-drill" /></svg>.
export function ToolSprite() {
  return (
    <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true">
      <defs>
        <symbol id="t-hammer" viewBox="0 0 100 100"><rect x="45" y="30" width="11" height="66" rx="4"/><rect x="18" y="10" width="60" height="22" rx="4"/><path d="M78 14 L95 6 L95 32 L78 28Z"/></symbol>
        <symbol id="t-drill" viewBox="0 0 100 100"><path d="M12 20h56a9 9 0 0 1 9 9v14a9 9 0 0 1-9 9H52v32a8 8 0 0 1-8 8h-8a8 8 0 0 1-8-8V52H12z"/><rect x="77" y="31" width="17" height="10" rx="2"/></symbol>
        <symbol id="t-saw" viewBox="0 0 100 100"><path d="M6 34 L76 24 L80 74 L10 66Z"/><path d="M76 20h10a8 8 0 0 1 8 8v40a8 8 0 0 1-8 8h-6Z"/></symbol>
        <symbol id="t-ladder" viewBox="0 0 100 100"><path d="M28 2h9v96h-9zM63 2h9v96h-9zM37 14h26v7H37zM37 35h26v7H37zM37 56h26v7H37zM37 77h26v7H37z"/></symbol>
        <symbol id="t-wrench" viewBox="0 0 100 100"><path d="M36 6 a20 20 0 1 0 28 0 v18 h-28z"/><rect x="43" y="38" width="14" height="58" rx="7"/></symbol>
        <symbol id="t-lantern" viewBox="0 0 100 100"><path d="M37 14a13 13 0 0 1 26 0v6H37z"/><rect x="28" y="22" width="44" height="58" rx="9"/><rect x="24" y="82" width="52" height="11" rx="3"/></symbol>
        <symbol id="t-tent" viewBox="0 0 100 100"><path fillRule="evenodd" d="M50 8 L94 90 H6 Z M50 50 L63 90 H37 Z"/></symbol>
        <symbol id="t-roller" viewBox="0 0 100 100"><rect x="4" y="44" width="18" height="12" rx="5"/><rect x="22" y="34" width="56" height="32" rx="13"/><rect x="78" y="44" width="18" height="12" rx="5"/></symbol>
        <symbol id="t-spade" viewBox="0 0 100 100"><rect x="34" y="2" width="32" height="9" rx="4.5"/><rect x="45" y="8" width="10" height="52" rx="3"/><path d="M28 56h44v16a22 22 0 0 1-44 0z"/></symbol>
      </defs>
    </svg>
  );
}

export function ToolIcon({ name, className = "icon" }: { name: string; className?: string }) {
  return (
    <svg className={className} viewBox="0 0 100 100" aria-hidden="true">
      <use href={`#t-${name}`} />
    </svg>
  );
}
