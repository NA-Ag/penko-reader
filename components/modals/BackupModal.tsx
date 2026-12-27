import {planRestore, type RestorePlan} from '../../utils/readerData';
import React, { useRef, useState } from 'react';
import { Translation } from '../../types';
import Dialog from '../ui/Dialog';
import { CheckIcon, DownloadIcon, InfoIcon, SpinnerIcon, UploadIcon } from '../ui/Icons';

interface BackupModalProps {
  isOpen: boolean;
  t: Translation;
  ids: string[];
  onExport: () => Promise<void>;
  onRestore: (plan:RestorePlan, replace:boolean) => Promise<number>;
  onClose: () => void;
}

/** Export the library to a JSON file, or merge a previous export back in. */
const BackupModal: React.FC<BackupModalProps> = ({ isOpen, ids, t, onExport, onRestore, onClose }) => {
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [plan,setPlan]=useState<RestorePlan>();
  const [replace,setReplace]=useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const handleRestore = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    setMessage(null);
    setPlan(undefined);
    setReplace(false);
    try {
      setPlan(planRestore(JSON.parse(await file.text()),new Set(ids)));
    } catch {
      setMessage({kind:'error',text:t.restoreInvalid});
    } finally {setBusy(false);}
  };

  const close=()=>{if(!busy){setMessage(null);setPlan(undefined);onClose();}};
  const commit=async()=>{
    if (!plan) return;
    setBusy(true);
    try {
      const count=await onRestore(plan,replace);
      setMessage({kind:'ok',text:`${t.saved} · ${count}`});
      setPlan(undefined);
    } catch {setMessage({kind:'error',text:t.restoreError});}
    finally {setBusy(false);}
  };

  return (
    <Dialog isOpen={isOpen} onClose={close} title={t.backupModalTitle} description={t.backupModalDesc} size="md" closeLabel={t.close}>
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-4 p-4 rounded-xl border border-line">
          <div className="w-10 h-10 rounded-lg bg-sunken flex items-center justify-center shrink-0 text-ink-soft">
            <DownloadIcon size={18} />
          </div>
          <div className="flex-1 min-w-32">
            <div className="text-sm font-medium text-ink">{t.backupExportBtn}</div>
            <div className="hint">JSON · {t.localFiles}</div>
          </div>
          <button disabled={busy} onClick={async () => {
            setBusy(true);
            try {await onExport();setMessage({kind:'ok',text:t.saved});}
            catch {setMessage({kind:'error',text:t.storeError});}
            finally {setBusy(false);}
          }} className="btn btn-primary btn-sm shrink-0" data-autofocus>
            {t.backupExportBtn}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-4 p-4 rounded-xl border border-line">
          <div className="w-10 h-10 rounded-lg bg-sunken flex items-center justify-center shrink-0 text-ink-soft">
            <UploadIcon size={18} />
          </div>
          <div className="flex-1 min-w-32">
            <div className="text-sm font-medium text-ink">{t.backupRestoreBtn}</div>
            <div className="hint">{t.backupRestoreHelper}</div>
          </div>
          <button onClick={() => fileRef.current?.click()} disabled={busy} className="btn btn-secondary btn-sm shrink-0">
            {busy ? <SpinnerIcon size={14} /> : null}
            {t.upload}
          </button>
          <input ref={fileRef} type="file" accept=".json,application/json" onChange={handleRestore} className="hidden" />
        </div>

        {plan && <section className="rounded-xl bg-sunken p-4 text-sm space-y-3">
          <p>{t.allBooks} · {plan.books.length}　{t.skipped} · {plan.skipped}</p>
          {!!plan.conflicts && <>
            <details><summary className="cursor-pointer">{t.backupExisting} · {plan.conflicts}</summary>
              <ul className="max-h-28 overflow-auto">{plan.books.filter(b=>ids.includes(b.id)).map(b=><li key={b.id}>{b.title}</li>)}</ul>
            </details>
            <label className="flex items-start gap-2"><input type="checkbox" className="mt-1" checked={replace} onChange={e=>setReplace(e.target.checked)}/>{t.replaceBooks}</label>
          </>}
          <button className="btn btn-primary" disabled={busy || (!replace && plan.books.length===plan.conflicts && !plan.categories.length)} onClick={commit}>
            {t.backupRestoreBtn} · {plan.books.length-(replace?0:plan.conflicts)}
          </button>
        </section>}
        {message && (
          <p
            role="status"
            className={`flex items-center gap-2 text-sm ${message.kind === 'ok' ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}
          >
            {message.kind === 'ok' ? <CheckIcon size={16} /> : <InfoIcon size={16} />}
            {message.text}
          </p>
        )}
      </div>
    </Dialog>
  );
};

export default BackupModal;
