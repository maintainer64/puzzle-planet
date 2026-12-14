import { useEffect, useState, type CSSProperties } from "react";
import { Check, CircleDot, Grid2X2, Lightbulb, LockKeyhole } from "lucide-react";
import { evidenceFor, type Deductions } from "../../lib/deduction";
import { META, OBJECTS, primeSectors, visibleSectors, type ObjectType, type TheoryDraft, type View } from "../../lib/model";
import { point, wedge } from "./polar";
import "./notebook.css";

const ringOrder: ObjectType[] = ["comet", "asteroid", "dwarf", "cloud", "empty", "x"];
const manual = ["без отметки", "исключено вручную", "гипотеза"];
const sectorNumber = (sector: number) => String(sector).padStart(2, "0");

function SymbolIcon({ object }: { object: ObjectType }) {
  return <svg className="object-symbol" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke={META[object].color} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round">
    {object === "comet" && <><path d="M3 14Q4 11 21 3Q14 20 10 21A5.6 5.6 0 0 1 3 14Z"/><circle cx="8.5" cy="15.5" r="2.5"/><path d="m12 12 5-5"/></>}
    {object === "asteroid" && <><path d="m4 7 5-4 7 1 5 6-1 7-6 4-6-1-5-6Z"/><circle cx="9" cy="10" r="2.2"/><circle cx="15" cy="15" r="1.5"/><path d="m15 8 1 1m-8 6 1 1"/></>}
    {object === "dwarf" && <><circle cx="12" cy="12" r="9"/><path d="M5 7q6 4 15 2M3 11q7 5 18 2M5 17q6 3 14 1"/></>}
    {object === "cloud" && <path d="M7 18a5 5 0 0 1-.5-10 6 6 0 0 1 11 0 5 5 0 0 1-.5 10 6 6 0 0 1-10 0Zm1-3q2 2 4 1m0-8q2-1 3 1"/>}
    {object === "empty" && <rect x="4" y="4" width="16" height="16" rx="1" strokeDasharray="7 8" strokeDashoffset="3"/>}
    {object === "x" && <><circle cx="12" cy="12" r="9"/><path d="m9 8 6 8m-6 0 6-8"/></>}
  </svg>;
}

// Polling replaces the room object regularly. Recompute only when the evidence changes.
function useDeductions(evidence: ReturnType<typeof evidenceFor> | null) {
  const key = evidence && JSON.stringify(evidence);
  const [result, setResult] = useState<{ key: string; data: Deductions | null }>();
  useEffect(() => {
    if (!key) return;
    const worker = new Worker(new URL("../../lib/deduction.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = ({ data }: MessageEvent<Deductions>) => setResult({ key, data });
    worker.onerror = () => setResult({ key, data: null });
    worker.postMessage(JSON.parse(key));
    return () => worker.terminate();
  }, [key]);
  return result?.key === key ? result.data : undefined;
}

type Props = {
  room: View; notes: number[][]; memo: string; dirty: boolean; busy: boolean; drafts: TheoryDraft[];
  mark: (row: number, column: number) => void; editMemo: (memo: string) => void; save: () => void;
  selected: number; onSelect: (sector: number) => void;
};

export function Notebook({ room, notes, memo, dirty, busy, drafts, mark, editMemo, save, selected, onSelect }: Props) {
  const [round, setRound] = useState(() => localStorage.getItem("puzzle-sheet") === "round");
  function switchShape(next: boolean) {
    setRound(next);
    localStorage.setItem("puzzle-sheet", next ? "round" : "table");
  }
  const visible = visibleSectors(room.earth, room.size);
  const evidence = evidenceFor(room, drafts);
  const hints = useDeductions(room.hintsEnabled && !room.board ? evidence : null);
  const { guesses } = evidence;
  const step = 360 / room.size;
  const confirmed = (sector: number) => room.board?.[sector - 1] ?? room.confirmed[sector];
  const cells = notes.map((row, i) => {
    const sector = i + 1;
    const mask = 1 << i;
    const known = confirmed(sector);
    return OBJECTS.map((object, j) => {
      const value = row[j];
      const theory = guesses.some(g => g.sector === sector && g.object === object);
      const excluded = known ? room.hintsEnabled && known !== object
        : !!hints?.possible.x && !(hints.possible[object] & mask);
      const conditional = !excluded && hints?.assumingTheories && !(hints.assumingTheories[object] & mask);
      const status = known === object ? "confirmed" : excluded ? "excluded" : conditional ? "conditional" : "";
      const description = status === "confirmed" ? "подтверждено" : excluded ? "исключено по данным" : conditional ? "исключено, если ваши теории верны" : "";
      const label = [`Сектор ${sector}, ${META[object].name}`, description, theory && "ваша теория", manual[value]].filter(Boolean).join(", ");
      const button = {
        "aria-label": label, title: label, disabled: busy,
        className: `note-cell mark-${value} ${status} ${theory ? "proposed" : ""}`,
        onClick: () => { onSelect(sector); mark(i, j); },
      };
      return { object, button, value, status, theory };
    });
  });

  function symbol(cell: typeof cells[number][number], icon: boolean) {
    const { object, status, value } = cell;
    return <>
      {icon && <SymbolIcon object={object}/>}
      {status === "confirmed" ? <Check className="auto-mark"/> : status ? <span className="auto-mark">×</span> : null}
      {value ? <span className="manual-mark">{value === 1 ? "×" : "●"}</span> : !icon && !status ? "·" : null}
    </>;
  }

  return <div className="notebook">
    <div className="board-heading">
      <div><span className="eyebrow">ЛИЧНАЯ РАБОЧАЯ ОБЛАСТЬ</span><h2>Ваш лист дедукции</h2></div>
      <div className="shape-switch" role="group" aria-label="Вид планшета">
        <button aria-pressed={!round} onClick={() => switchShape(false)}><Grid2X2 size={15}/>Таблица</button>
        <button aria-pressed={round} onClick={() => switchShape(true)}><CircleDot size={15}/>Круг</button>
      </div>
      <button className="button secondary" disabled={busy || !dirty} onClick={save}><Check size={15}/>{dirty ? "Сохранить" : "Сохранено"}</button>
    </div>
    <div className="sheet-help">
      <span>Нажмите на объект</span><span><b className="hand-cross">×</b> исключить</span>→<span><b className="lime">●</b> гипотеза</span>→<span>снять отметку</span>
      {guesses.length > 0 && <span className="theory-key">◯ Ваша теория</span>}
    </div>
    {room.hintsEnabled && <div className="clue-key" role="status">
      <Lightbulb size={15}/>
      {room.board ? "Карта открыта" : hints === undefined ? "Проверяем варианты…" : !hints?.possible.x ? "Не удалось рассчитать подсказки" : <>
        <span><b>×</b> Исключено по данным</span>
        {guesses.length > 0 && <span className="theory-key">{hints.assumingTheories
          ? <><b>×</b> Если ваши теории верны</>
          : "Ваши теории противоречат данным или друг другу"}</span>}
      </>}
    </div>}

    {round ? <div className="wheel-layout">
      <div className="deduction-wheel" role="group" aria-label={`Круглый планшет, ${room.size} секторов`}>
        <svg viewBox="0 0 600 600" className="wheel-sky">
          {cells.map((_, i) => {
            const sector = i + 1, angle = step * i;
            const pos = point(275, angle + step / 2);
            return <g key={i} className={`slice ${visible.includes(sector) ? "in-view" : ""}`}
              role="button" tabIndex={0} aria-pressed={sector === selected} aria-label={`Выбрать сектор ${sector}`}
              onClick={() => onSelect(sector)} onKeyDown={e => {
                if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelect(sector); }
              }}>
              <path className="slice-base" d={wedge(angle, angle + step, 62, 294)}/>
              <path className="slice-rim" d={wedge(angle, angle + step, 256, 294)}/>
              <text x={pos.x} y={pos.y} dominantBaseline="central" textAnchor="middle">{sectorNumber(sector)}</text>
            </g>;
          })}
          <circle cx="300" cy="300" r="54" fill="#101724" stroke="#445267" strokeDasharray="2 5"/>
          <text x="300" y="287" textAnchor="middle" className="hub-label">СЕКТОР</text>
          <text x="300" y="324" textAnchor="middle" className="hub-number">{sectorNumber(selected)}</text>
        </svg>
        {cells.map((row, i) => ringOrder.map((object, k) => {
          const cell = row[OBJECTS.indexOf(object)];
          const pos = point(78 + 32 * k, (i + .5) * step);
          const style: CSSProperties = { left: pos.x / 6 + "%", top: pos.y / 6 + "%" };
          const blank = object === "comet" && !primeSectors.has(i + 1) && !cell.theory && !cell.value;
          return <button key={i + object} {...cell.button} style={style}>{symbol(cell, !blank)}</button>;
        }))}
      </div>
      <div className="sector-detail">
        <div className="section-title"><h3>Сектор {sectorNumber(selected)}</h3><span>{visible.includes(selected) ? "Виден" : "За горизонтом"}</span></div>
        {ringOrder.map(object => {
          const cell = cells[selected - 1][OBJECTS.indexOf(object)];
          return <button key={object} {...cell.button}>
            <SymbolIcon object={object}/><span className="detail-name">{META[object].name}</span>
            <span className="detail-mark">{symbol(cell, false)}</span>
          </button>;
        })}
        <p>Нажмите на номер сектора, чтобы увидеть его отметки.</p>
      </div>
    </div> : <div className="deduction-scroll">
      <table className="deduction-table">
        <thead><tr><th>СЕКТОР</th>{OBJECTS.map(t => <th key={t} title={META[t].name}><SymbolIcon object={t}/><small>{META[t].name}</small></th>)}</tr></thead>
        <tbody>{cells.map((row, i) => <tr key={i} className={visible.includes(i + 1) ? "visible-row" : ""}>
          <th><button aria-label={`Выбрать сектор ${i + 1}`} aria-pressed={selected === i + 1} onClick={() => onSelect(i + 1)}>
            {sectorNumber(i + 1)}{confirmed(i + 1) && <Check size={12}/>}
          </button></th>
          {row.map(cell => <td key={cell.object}><button {...cell.button}>{symbol(cell, false)}</button></td>)}
        </tr>)}</tbody>
      </table>
    </div>}
    <label className="memo-label" htmlFor="memo">СВОБОДНЫЕ ЗАМЕТКИ <LockKeyhole size={12}/></label>
    <textarea id="memo" maxLength={3000} value={memo} disabled={busy} onChange={e => editMemo(e.target.value)} placeholder="Сопоставьте наблюдения. Что уже можно исключить?"/>
    {dirty && <p className="save-warning">Записи ещё не сохранены. Нажмите «Сохранить» перед выходом.</p>}
  </div>;
}
