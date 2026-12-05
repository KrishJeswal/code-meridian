// The landing page's illustrations: drawn, not captured, and unlabelled, so
// they show the shape of the product without making claims about anyone's
// code. Every colour is a canvas token (surface, border, accent, incoming,
// outgoing) via Tailwind classes; nothing here defines a colour. Static.

const edge = "fill-none stroke-border-strong";
const box = "fill-surface-raised stroke-border-strong";
const ink = "fill-text-faint";

// A short grey bar where a label would be: a row has a name, but not one
// that means anything.
function Bar({ x, y, w, cls = ink }: { x: number; y: number; w: number; cls?: string }) {
  return <rect x={x} y={y} width={w} height={4} rx={2} className={cls} />;
}

// The hero: a folded map with one folder opened into rows, and one row
// selected. What it imports leaves in amber; what imports it arrives in
// green. Everything else stays grey, as on the canvas.
export function MapFigure() {
  const left = [
    { y: 52, h: 34 },
    { y: 112, h: 52 },
    { y: 190, h: 26 },
    { y: 242, h: 44 },
    { y: 312, h: 30 },
  ];
  const right = [
    { y: 70, h: 30 },
    { y: 128, h: 60 },
    { y: 214, h: 38 },
    { y: 280, h: 26 },
  ];
  const rows = [0, 1, 2, 3, 4, 5, 6];
  const panel = { x: 214, y: 92, w: 156, header: 30, row: 22 };
  const rowY = (i: number) => panel.y + panel.header + 8 + i * panel.row;
  const selected = 3;
  const sy = rowY(selected) + 6;
  return (
    <svg viewBox="0 0 560 380" className="h-auto w-full" aria-hidden>
      {/* Grey context edges first, so highlighted ones draw over them. */}
      {left.map((b, i) =>
        i === 1 || i === 3 ? null : <path key={`lg${i}`} d={`M120 ${b.y + b.h / 2} C 170 ${b.y + b.h / 2}, 170 ${rowY(i + 1) + 6}, ${panel.x} ${rowY(i + 1) + 6}`} className={edge} strokeWidth={1} opacity={0.55} />,
      )}
      {right.map((b, i) =>
        i === 1 ? null : <path key={`rg${i}`} d={`M${panel.x + panel.w} ${rowY(i * 2) + 6} C ${panel.x + panel.w + 50} ${rowY(i * 2) + 6}, 390 ${b.y + b.h / 2}, 440 ${b.y + b.h / 2}`} className={edge} strokeWidth={1} opacity={0.55} />,
      )}
      <path d="M120 69 C 160 40, 400 40, 440 85" className={edge} strokeWidth={1} opacity={0.4} />
      <path d="M120 327 C 200 360, 380 360, 440 293" className={edge} strokeWidth={1} opacity={0.4} />

      {/* Into the selected row: what imports it. */}
      <path d={`M120 138 C 170 138, 170 ${sy}, ${panel.x} ${sy}`} className="fill-none stroke-incoming" strokeWidth={1.5} />
      <path d={`M120 264 C 170 264, 170 ${sy}, ${panel.x} ${sy}`} className="fill-none stroke-incoming" strokeWidth={1.5} />
      {/* Out of it: what it imports. */}
      <path d={`M${panel.x + panel.w} ${sy} C ${panel.x + panel.w + 50} ${sy}, 390 158, 440 158`} className="fill-none stroke-outgoing" strokeWidth={1.5} />

      {left.map((b, i) => (
        <g key={`l${i}`}>
          <rect x={40} y={b.y} width={80} height={b.h} rx={5} className={box} strokeWidth={1} />
          <Bar x={50} y={b.y + 10} w={i % 2 ? 44 : 56} />
        </g>
      ))}
      {right.map((b, i) => (
        <g key={`r${i}`}>
          <rect x={440} y={b.y} width={80} height={b.h} rx={5} className={box} strokeWidth={1} />
          <Bar x={450} y={b.y + 10} w={i % 2 ? 52 : 40} />
        </g>
      ))}

      {/* The opened folder: one object, a header and rows. */}
      <rect x={panel.x} y={panel.y} width={panel.w} height={panel.header + 16 + rows.length * panel.row} rx={5} className="fill-surface-raised stroke-text-faint" strokeWidth={1} />
      <rect x={panel.x} y={panel.y} width={panel.w} height={panel.header} rx={5} className="fill-surface-sunken" />
      <Bar x={panel.x + 10} y={panel.y + 10} w={64} cls="fill-text-muted" />
      <Bar x={panel.x + 10} y={panel.y + 19} w={36} />
      {rows.map((i) =>
        i === selected ? (
          <g key={i}>
            <rect x={panel.x + 4} y={rowY(i) - 3} width={panel.w - 8} height={18} rx={2} className="fill-accent/15 stroke-accent" strokeWidth={1} />
            <Bar x={panel.x + 12} y={rowY(i) + 4} w={84} cls="fill-accent" />
          </g>
        ) : (
          <Bar key={i} x={panel.x + 12} y={rowY(i) + 4} w={[72, 96, 60, 0, 88, 54, 78][i]} />
        ),
      )}
    </svg>
  );
}

// One file and its blast radius: what depends on it, one step and two steps
// out, on the left; what it needs on the right.
export function ReachFigure() {
  const one = [70, 130, 190, 250];
  const two = [46, 100, 154, 208, 262, 304];
  const needs = [110, 210];
  return (
    <svg viewBox="0 0 520 340" className="h-auto w-full" aria-hidden>
      {two.map((y, i) => (
        <path key={`t${i}`} d={`M92 ${y + 8} C 130 ${y + 8}, 150 ${one[Math.min(3, Math.floor(i / 1.5))] + 10}, 186 ${one[Math.min(3, Math.floor(i / 1.5))] + 10}`} className="fill-none stroke-incoming" strokeWidth={1} opacity={0.45} />
      ))}
      {one.map((y, i) => (
        <path key={`o${i}`} d={`M246 ${y + 10} C 280 ${y + 10}, 290 170, 318 170`} className="fill-none stroke-incoming" strokeWidth={1.5} />
      ))}
      {needs.map((y, i) => (
        <path key={`n${i}`} d={`M382 170 C 410 170, 420 ${y + 12}, 446 ${y + 12}`} className="fill-none stroke-outgoing" strokeWidth={1.5} />
      ))}
      {two.map((y, i) => (
        <rect key={`tb${i}`} x={36} y={y} width={56} height={16} rx={5} className="fill-surface-raised stroke-border" strokeWidth={1} opacity={0.75} />
      ))}
      {one.map((y, i) => (
        <g key={`ob${i}`}>
          <rect x={186} y={y} width={60} height={20} rx={5} className={box} strokeWidth={1} />
          <Bar x={194} y={y + 8} w={36} />
        </g>
      ))}
      <rect x={318} y={154} width={64} height={32} rx={5} className="fill-accent/15 stroke-accent" strokeWidth={1.25} />
      <Bar x={328} y={168} w={40} cls="fill-accent" />
      {needs.map((y, i) => (
        <g key={`nb${i}`}>
          <rect x={446} y={y} width={56} height={24} rx={5} className={box} strokeWidth={1} />
          <Bar x={454} y={y + 10} w={32} />
        </g>
      ))}
    </svg>
  );
}

// From archive to map: files become nodes, imports become edges, and what
// couldn't be resolved is set aside and counted rather than drawn.
export function PipelineFigure() {
  // Everything sits on one centre line (y 169): the file grid, the arrow,
  // and the graph with its set-aside pair beneath.
  const files = Array.from({ length: 12 }, (_, i) => ({ x: 30 + (i % 3) * 30, y: 105 + Math.floor(i / 3) * 34 }));
  const nodes = [
    { x: 300, y: 70 },
    { x: 350, y: 130 },
    { x: 290, y: 190 },
    { x: 380, y: 230 },
    { x: 440, y: 110 },
    { x: 450, y: 200 },
  ];
  const links: [number, number][] = [
    [0, 1],
    [1, 2],
    [1, 4],
    [2, 3],
    [3, 5],
    [4, 5],
    [0, 4],
  ];
  return (
    <svg viewBox="6 36 484 266" className="h-auto w-full" aria-hidden>
      {files.map((f, i) => (
        <rect key={i} x={f.x} y={f.y} width={22} height={26} rx={2} className={box} strokeWidth={1} />
      ))}
      <path d="M136 169 H 248" className="fill-none stroke-text-faint" strokeWidth={1} strokeDasharray="3 4" />
      <path d="M242 163 L 250 169 L 242 175" className="fill-none stroke-text-faint" strokeWidth={1} />
      {links.map(([a, b], i) => (
        <path key={i} d={`M${nodes[a].x} ${nodes[a].y} L ${nodes[b].x} ${nodes[b].y}`} className={edge} strokeWidth={1} />
      ))}
      {nodes.map((n, i) => (
        <rect key={i} x={n.x - 16} y={n.y - 10} width={32} height={20} rx={5} className={box} strokeWidth={1} />
      ))}
      {/* Set aside, counted, not connected. */}
      {[0, 1].map((i) => (
        <rect key={`u${i}`} x={330 + i * 40} y={262} width={28} height={16} rx={5} className="fill-none stroke-border-strong" strokeWidth={1} strokeDasharray="3 3" />
      ))}
    </svg>
  );
}
