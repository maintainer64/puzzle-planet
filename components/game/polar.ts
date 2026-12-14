export function point(radius: number, angle: number) {
  const a = (angle - 90) * Math.PI / 180;
  return { x: 300 + radius * Math.cos(a), y: 300 + radius * Math.sin(a) };
}
export function wedge(from: number, to: number, inner: number, outer: number) {
  const a = point(outer, from), b = point(outer, to), c = point(inner, to), d = point(inner, from);
  return `M ${a.x} ${a.y} A ${outer} ${outer} 0 0 1 ${b.x} ${b.y} L ${c.x} ${c.y} A ${inner} ${inner} 0 0 0 ${d.x} ${d.y} Z`;
}
