import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle, CalendarDays, CheckCircle2, FileImage, LoaderCircle,
  Plus, Receipt, ScanLine, Sparkles, Trash2, Upload, X,
} from 'lucide-react';
import {
  createFinancialTicket,
  deleteFinancialTicket,
  getLegacyTicketImportPreview,
  importLegacyFinancialTickets,
  listFinancialTickets,
  scanTicketImage,
} from '../../services/financial/ticketData';

const money = (value) => new Intl.NumberFormat('es-AR', {
  style: 'currency',
  currency: 'ARS',
  maximumFractionDigits: 2,
}).format(Number(value) || 0);

function todayString() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

const emptyDraft = () => ({
  merchant: '',
  merchantType: '',
  date: todayString(),
  total: '',
  currency: 'ARS',
  confidence: null,
  rawText: '',
  source: 'manual',
  items: [],
});

export default function TicketScanner({ onAddTicket, onAskCopilot, setActiveTab }) {
  const fileInputRef = useRef(null);
  const [tickets, setTickets] = useState([]);
  const [selectedFile, setSelectedFile] = useState(null);
  const [draft, setDraft] = useState(null);
  const [legacyPreview, setLegacyPreview] = useState(null);
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [saving, setSaving] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const refresh = async () => {
    setLoading(true);
    setError('');
    try {
      const [remoteTickets, preview] = await Promise.all([
        listFinancialTickets(),
        getLegacyTicketImportPreview(),
      ]);
      setTickets(remoteTickets);
      setLegacyPreview(preview);
    } catch (loadError) {
      setError(loadError.message || 'No se pudo cargar el historial de tickets.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void refresh(); }, []);

  const handleChooseFile = (event) => {
    const file = event.target.files?.[0] || null;
    setError('');
    setNotice('');
    setDraft(null);

    if (!file) {
      setSelectedFile(null);
      return;
    }
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setSelectedFile(null);
      setError('Elegí una imagen JPG, PNG o WebP.');
      event.target.value = '';
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setSelectedFile(null);
      setError('La imagen debe pesar menos de 4 MB.');
      event.target.value = '';
      return;
    }
    setSelectedFile(file);
  };

  const handleScan = async () => {
    if (!selectedFile || !privacyAccepted || scanning) return;
    setScanning(true);
    setError('');
    setNotice('');
    try {
      const result = await scanTicketImage(selectedFile);
      setDraft(result);
      setNotice('Lectura preliminar lista. Corregí cualquier dato antes de guardar.');
    } catch (scanError) {
      setError(scanError.message || 'No se pudo leer la imagen.');
    } finally {
      setScanning(false);
    }
  };

  const updateItem = (index, key, value) => {
    setDraft((current) => ({
      ...current,
      items: current.items.map((item, itemIndex) => itemIndex === index
        ? { ...item, [key]: value }
        : item),
    }));
  };

  const addItem = () => setDraft((current) => ({
    ...current,
    items: [...current.items, { description: '', quantity: 1, unitPrice: 0, lineTotal: 0 }],
  }));

  const handleSave = async (event) => {
    event.preventDefault();
    if (!draft || saving) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const saved = await createFinancialTicket(draft);
      setTickets((current) => [saved, ...current.filter((item) => item.id !== saved.id)]);
      onAddTicket?.(saved);
      setDraft(null);
      setSelectedFile(null);
      setPrivacyAccepted(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
      setNotice('Ticket confirmado y guardado en tu cuenta.');
    } catch (saveError) {
      setError(saveError.message || 'No se pudo guardar el ticket.');
    } finally {
      setSaving(false);
    }
  };

  const handleImport = async () => {
    if (!legacyPreview?.tickets?.length || importing) return;
    setImporting(true);
    setError('');
    setNotice('');
    try {
      const result = await importLegacyFinancialTickets(legacyPreview.tickets);
      await refresh();
      setNotice(`Importación finalizada: ${result.imported} tickets nuevos y ${result.skipped} duplicados omitidos. La copia local se conservó.`);
      setLegacyPreview((current) => ({ ...current, tickets: [], alreadyImported: true }));
    } catch (importError) {
      setError(importError.message || 'No se pudo completar la importación.');
    } finally {
      setImporting(false);
    }
  };

  const handleDelete = async (ticket) => {
    if (!window.confirm(`¿Eliminar el ticket de ${ticket.merchant}? Sus movimientos financieros no se modificarán.`)) return;
    try {
      await deleteFinancialTicket(ticket.id);
      setTickets((current) => current.filter((item) => item.id !== ticket.id));
    } catch (deleteError) {
      setError(deleteError.message || 'No se pudo eliminar el ticket.');
    }
  };

  const startManual = () => {
    setSelectedFile(null);
    setDraft(emptyDraft());
    setError('');
    setNotice('');
  };

  return (
    <section className="space-y-6">
      <header className="rounded-2xl border border-sky-500/20 bg-gradient-to-br from-slate-900 via-sky-950/30 to-slate-900 p-5">
        <div className="flex items-center gap-2 text-sky-300"><ScanLine className="h-5 w-5" /><span className="text-xs font-bold uppercase tracking-wider">OCR con revisión humana</span></div>
        <h1 className="mt-2 text-2xl font-extrabold text-white">Tickets y comprobantes</h1>
        <p className="mt-1 max-w-2xl text-sm text-slate-400">Leé tickets de compra, corregí comercio, fecha, total y productos; guardá una copia estructurada vinculada a tu cuenta.</p>
      </header>

      <div className="grid gap-4 lg:grid-cols-[1fr_0.85fr]">
        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
          <div className="flex items-center gap-2 text-white"><FileImage className="h-5 w-5 text-sky-400" /><h2 className="font-bold">Cargar una imagen</h2></div>
          <p className="mt-2 text-xs text-slate-400">JPG, PNG o WebP · hasta 4 MB. La imagen se envía al servicio OCR configurado para extraer texto; no se almacena como archivo.</p>
          <input ref={fileInputRef} type="file" accept="image/jpeg,image/png,image/webp" onChange={handleChooseFile} className="mt-4 block w-full text-xs text-slate-300 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-700 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-white hover:file:bg-slate-600" />
          {selectedFile && <p className="mt-2 break-all text-xs text-sky-300">{selectedFile.name} · {(selectedFile.size / 1024).toFixed(0)} KB</p>}
          <label className="mt-4 flex items-start gap-2 text-xs text-slate-400">
            <input type="checkbox" checked={privacyAccepted} onChange={(event) => setPrivacyAccepted(event.target.checked)} className="mt-0.5 accent-sky-400" />
            <span>Autorizo a enviar esta imagen al proveedor de IA configurado para procesarla. Revisaré los campos reconocidos antes de guardarlos.</span>
          </label>
          <button type="button" onClick={handleScan} disabled={!selectedFile || !privacyAccepted || scanning} className="mt-4 inline-flex items-center gap-2 rounded-xl bg-sky-400 px-4 py-2.5 text-sm font-bold text-slate-950 disabled:cursor-not-allowed disabled:opacity-50">
            {scanning ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <ScanLine className="h-4 w-4" />}
            {scanning ? 'Procesando imagen…' : 'Leer ticket con OCR'}
          </button>
          <div className="my-4 border-t border-slate-800" />
          <button type="button" onClick={startManual} className="inline-flex items-center gap-2 rounded-xl border border-slate-700 px-4 py-2.5 text-sm font-semibold text-slate-200 hover:bg-slate-800"><Plus className="h-4 w-4" />Cargar ticket manualmente</button>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
          <div className="flex items-center gap-2 text-white"><Receipt className="h-5 w-5 text-emerald-400" /><h2 className="font-bold">Datos protegidos</h2></div>
          <ul className="mt-3 space-y-2 text-xs leading-relaxed text-slate-400">
            <li>• Los tickets se guardan con el identificador de tu cuenta.</li>
            <li>• Las filas y los productos tienen políticas RLS independientes.</li>
            <li>• El alta del ticket y sus productos se realiza en una sola transacción de base de datos.</li>
            <li>• La foto y el texto bruto del comprobante no se almacenan; sólo se guardan los campos y productos que revises y confirmes.</li>
            <li>• Ningún ticket crea un gasto automáticamente: vos decidís cuándo registrar el movimiento.</li>
          </ul>
        </div>
      </div>

      {legacyPreview?.blockedByOtherUser && <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-100" role="status"><p className="font-bold">El historial local está asociado a otra cuenta.</p><p className="mt-1 text-xs">No se importará en esta sesión. Los datos del navegador permanecen intactos.</p></div>}
      {legacyPreview?.tickets?.length > 0 && !legacyPreview.blockedByOtherUser && (
        <div className="rounded-xl border border-sky-500/30 bg-sky-500/10 p-4 text-sm text-sky-100">
          <p className="font-bold">Encontramos {legacyPreview.tickets.length} tickets antiguos en este navegador.</p>
          <p className="mt-1 text-xs">La importación evita duplicados y conserva la copia local.</p>
          <button type="button" onClick={handleImport} disabled={importing} className="mt-3 rounded-lg bg-sky-400 px-3 py-2 text-xs font-bold text-slate-950 disabled:opacity-60">{importing ? 'Importando…' : 'Importar historial antiguo'}</button>
          {legacyPreview.invalidCount > 0 && <p className="mt-2 text-xs text-amber-200">{legacyPreview.invalidCount} registros no cumplen el formato y serán omitidos.</p>}
        </div>
      )}

      {error && <div role="alert" className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-200"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{error}</div>}
      {notice && <div role="status" className="flex items-start gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-200"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />{notice}</div>}

      {draft && (
        <form onSubmit={handleSave} className="space-y-4 rounded-2xl border border-amber-500/30 bg-slate-900 p-5">
          <div className="flex flex-wrap items-start justify-between gap-3"><div><div className="flex items-center gap-2 text-amber-300"><Sparkles className="h-4 w-4" /><span className="text-xs font-bold uppercase tracking-wider">Revisá antes de guardar</span></div><h2 className="mt-1 text-lg font-bold text-white">{draft.source === 'ocr' ? 'Resultado del OCR' : 'Nuevo ticket manual'}</h2></div>{draft.confidence !== null && <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-xs font-semibold text-amber-200">Confianza estimada: {draft.confidence}%</span>}</div>
          <p className="text-xs text-slate-400">La confianza es una estimación del modelo, no una garantía de exactitud. Corregí los importes según el comprobante original.</p>
          <div className="grid gap-3 md:grid-cols-3">
            <label className="text-xs text-slate-400 md:col-span-1">Comercio
              <input required minLength="2" maxLength="120" value={draft.merchant} onChange={(event) => setDraft({ ...draft, merchant: event.target.value })} className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white" placeholder="Supermercado" />
            </label>
            <label className="text-xs text-slate-400">Fecha
              <input required type="date" max={todayString()} value={draft.date} onChange={(event) => setDraft({ ...draft, date: event.target.value })} className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white" />
            </label>
            <label className="text-xs text-slate-400">Total (ARS)
              <input required type="number" min="0.01" step="0.01" value={draft.total} onChange={(event) => setDraft({ ...draft, total: event.target.value })} className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white" />
            </label>
            <label className="text-xs text-slate-400 md:col-span-3">Tipo de comercio (opcional)
              <input maxLength="60" value={draft.merchantType} onChange={(event) => setDraft({ ...draft, merchantType: event.target.value })} className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white" placeholder="Supermercado, almacén, farmacia…" />
            </label>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950 p-3">
            <div className="mb-3 flex items-center justify-between gap-2"><h3 className="text-sm font-bold text-white">Productos reconocidos ({draft.items.length})</h3><button type="button" onClick={addItem} className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs font-semibold text-slate-200"><Plus className="h-3.5 w-3.5" />Agregar</button></div>
            {draft.items.length === 0 ? <p className="text-xs text-slate-500">No se detectaron productos. Podés guardar sólo el comercio y el total, o agregar los productos manualmente.</p> : (
              <div className="space-y-3">
                {draft.items.map((item, index) => (
                  <div key={index} className="grid gap-2 border-b border-slate-800 pb-3 last:border-0 sm:grid-cols-[1.5fr_0.6fr_0.8fr_0.8fr_auto]">
                    <label className="text-[10px] text-slate-500 sm:col-span-1">Producto<input value={item.description} onChange={(event) => updateItem(index, 'description', event.target.value)} required minLength="2" maxLength="160" className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-2 text-xs text-white" /></label>
                    <label className="text-[10px] text-slate-500">Cant.<input type="number" min="0.001" step="0.001" value={item.quantity} onChange={(event) => updateItem(index, 'quantity', event.target.value)} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-2 text-xs text-white" /></label>
                    <label className="text-[10px] text-slate-500">Precio unit.<input type="number" min="0" step="0.01" value={item.unitPrice} onChange={(event) => updateItem(index, 'unitPrice', event.target.value)} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-2 text-xs text-white" /></label>
                    <label className="text-[10px] text-slate-500">Subtotal<input type="number" min="0" step="0.01" value={item.lineTotal} onChange={(event) => updateItem(index, 'lineTotal', event.target.value)} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-2 text-xs text-white" /></label>
                    <button type="button" onClick={() => setDraft((current) => ({ ...current, items: current.items.filter((_, itemIndex) => itemIndex !== index) }))} className="self-end rounded-lg p-2 text-slate-500 hover:bg-rose-500/10 hover:text-rose-300" aria-label="Quitar producto"><X className="h-4 w-4" /></button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {draft.rawText && <details className="rounded-xl border border-slate-800 bg-slate-950 p-3"><summary className="cursor-pointer text-xs font-semibold text-slate-400">Ver texto OCR extraído</summary><pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap text-xs text-slate-500">{draft.rawText}</pre></details>}
          <div className="flex flex-wrap items-center justify-end gap-2"><button type="button" onClick={() => { setDraft(null); setSelectedFile(null); if (fileInputRef.current) fileInputRef.current.value = ''; }} className="rounded-xl border border-slate-700 px-4 py-2.5 text-sm text-slate-300">Cancelar</button><button type="submit" disabled={saving} className="rounded-xl bg-emerald-400 px-5 py-2.5 text-sm font-bold text-slate-950 disabled:opacity-60">{saving ? 'Guardando…' : 'Confirmar y guardar ticket'}</button></div>
        </form>
      )}

      <section className="space-y-3">
        <div className="flex items-center justify-between gap-3"><div><h2 className="text-lg font-bold text-white">Historial de tu cuenta</h2><p className="text-xs text-slate-400">Tickets persistidos en Supabase y aislados por usuario.</p></div><button type="button" onClick={() => void refresh()} className="rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-300 hover:bg-slate-800">Actualizar</button></div>
        {loading ? <p className="text-sm text-slate-400">Cargando tickets…</p> : tickets.length === 0 ? <div className="rounded-2xl border border-dashed border-slate-700 p-8 text-center"><Receipt className="mx-auto h-8 w-8 text-slate-500" /><h3 className="mt-3 font-bold text-white">Todavía no hay tickets guardados</h3><p className="mt-1 text-sm text-slate-400">Escaneá o cargá tu primer comprobante.</p></div> : (
          <div className="space-y-3">
            {tickets.map((ticket) => (
              <article key={ticket.id} className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="font-bold text-white">{ticket.merchant}</h3><p className="mt-1 flex items-center gap-1.5 text-xs text-slate-400"><CalendarDays className="h-3.5 w-3.5" />{ticket.date} · {ticket.items.length} productos · {ticket.source === 'ocr' ? 'OCR revisado' : ticket.source === 'legacy' ? 'Importado' : 'Manual'}</p></div><div className="flex items-center gap-2"><span className="font-mono text-lg font-extrabold text-white">{money(ticket.total)}</span><button type="button" onClick={() => handleDelete(ticket)} aria-label="Eliminar ticket" className="rounded-lg p-2 text-slate-500 hover:bg-rose-500/10 hover:text-rose-300"><Trash2 className="h-4 w-4" /></button></div></div>
                {ticket.items.length > 0 && <div className="mt-3 space-y-1 border-t border-slate-800 pt-3">{ticket.items.slice(0, 8).map((item) => <div key={item.id} className="flex items-center justify-between gap-3 text-xs"><span className="text-slate-300">{item.quantity} × {item.description}</span><span className="font-mono text-slate-400">{money(item.lineTotal)}</span></div>)}{ticket.items.length > 8 && <p className="text-[10px] text-slate-500">y {ticket.items.length - 8} productos más</p>}</div>}
                {onAskCopilot && <button type="button" onClick={() => { onAskCopilot(`Analizá mi ticket de ${ticket.merchant} del ${ticket.date} por ${money(ticket.total)}. Revisá oportunidades de ahorro sin inventar precios actuales.`); setActiveTab?.('chat'); }} className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-sky-300 hover:text-sky-200"><Sparkles className="h-3.5 w-3.5" />Analizar con el copiloto</button>}
              </article>
            ))}
          </div>
        )}
      </section>
    </section>
  );
}
