import { useMemo, useState } from 'react';
import { STAGE_CLEAR_IMAGE, MOTHER_IMAGES, PRIMARY_TOTAL } from '../config.js';
import { CrownIcon, BookIcon, SpeakerIcon } from './Icons.jsx';

function Overlay({ children, onClose, className = '' }) {
  return (
    <div className={`overlay ${className}`} role="dialog" aria-modal="true" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose?.(); }}>
      {children}
    </div>
  );
}

export function StageClearModal({ crown, round, onContinue }) {
  return (
    <Overlay className="celebrate">
      <div className="modal modal-clear">
        <img className="clear-art" src={STAGE_CLEAR_IMAGE} alt="Stage Clear" draggable={false} />
        <p className="modal-sub">Ronde {round} selesai! 36 anak ayam berkumpul.</p>
        <div className="reward"><CrownIcon className="pill-icon" /> <b>+1</b> <span>Total Mahkota: {crown}</span></div>
        <button className="btn btn-primary" onClick={onContinue} autoFocus>LANJUTKAN</button>
      </div>
    </Overlay>
  );
}

export function GameOverModal({ round, chicks, words, onRetry }) {
  return (
    <Overlay>
      <div className="modal modal-over">
        <img className="over-art" src={MOTHER_IMAGES.angry} alt="" draggable={false} />
        <h2>Waktu Habis!</h2>
        <p className="modal-sub">Ronde {round} gagal. Mahkota tidak bertambah, Buku tetap tersimpan.</p>
        <div className="over-stats">
          <div><b>{chicks}/{PRIMARY_TOTAL}</b><span>Anak ayam</span></div>
          <div><b>{words}</b><span>Kata ronde ini</span></div>
        </div>
        <button className="btn btn-primary" onClick={onRetry} autoFocus>ULANGI RONDE</button>
      </div>
    </Overlay>
  );
}

function Toggle({ label, on, onChange, icon }) {
  return (
    <button className={`toggle ${on ? 'on' : ''}`} onClick={() => onChange(!on)} role="switch" aria-checked={on}>
      {icon}
      <span className="toggle-label">{label}</span>
      <span className="switch"><span /></span>
    </button>
  );
}

export function SettingsModal({ audio, onAudio, onClose, onOpenBook, onReset, storageKind }) {
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <Overlay onClose={onClose}>
      <div className="modal modal-settings">
        <h2>Pengaturan</h2>
        {!confirm ? (
          <>
            <Toggle label="Musik (BGM)" on={audio.bgm} onChange={(v) => onAudio({ bgm: v })} icon={<SpeakerIcon on={audio.bgm} className="t-icon" />} />
            <label className="slider">
              <span>Volume musik</span>
              <input type="range" min="0" max="1" step="0.05" value={audio.bgmVolume} onChange={(e) => onAudio({ bgmVolume: Number(e.target.value) })} />
            </label>
            <Toggle label="Efek suara (SFX)" on={audio.sfx} onChange={(v) => onAudio({ sfx: v })} icon={<SpeakerIcon on={audio.sfx} className="t-icon" />} />
            <label className="slider">
              <span>Volume efek</span>
              <input type="range" min="0" max="1" step="0.05" value={audio.sfxVolume} onChange={(e) => onAudio({ sfxVolume: Number(e.target.value) })} />
            </label>
            <button className="btn btn-soft" onClick={onOpenBook}><BookIcon className="btn-icon" /> Koleksi Buku</button>
            <button className="btn btn-danger-soft" onClick={() => setConfirm(true)}>Reset seluruh progres</button>
            {storageKind === 'memory' && <p className="warn">Penyimpanan perangkat tidak tersedia: progres tidak akan tersimpan.</p>}
            <button className="btn btn-primary" onClick={onClose}>TUTUP</button>
          </>
        ) : (
          <>
            <p className="confirm-text">Hapus <b>semua</b> progres? Mahkota, Buku, dan ronde berjalan akan dihapus permanen.</p>
            <button className="btn btn-danger" disabled={busy} onClick={async () => { setBusy(true); await onReset(); setBusy(false); setConfirm(false); onClose(); }}>Ya, hapus semua</button>
            <button className="btn btn-soft" onClick={() => setConfirm(false)}>Batal</button>
          </>
        )}
      </div>
    </Overlay>
  );
}

export function BookModal({ words, onClose }) {
  const [q, setQ] = useState('');
  const list = useMemo(() => {
    const k = q.trim().toUpperCase();
    return k ? words.filter((w) => w.includes(k)) : words;
  }, [q, words]);
  return (
    <Overlay onClose={onClose}>
      <div className="modal modal-book">
        <h2><BookIcon className="h-icon" /> Buku Kata <small>{words.length}</small></h2>
        <input className="search" placeholder="Cari kata…" value={q} onChange={(e) => setQ(e.target.value)} inputMode="text" autoCapitalize="characters" />
        <div className="word-list">
          {list.length === 0 && <p className="empty">{words.length ? 'Tidak ada yang cocok.' : 'Belum ada kata. Ayo main!'}</p>}
          {list.slice(0, 2000).map((w) => <span key={w} className="word-chip">{w}</span>)}
          {list.length > 2000 && <p className="empty">…dan {list.length - 2000} kata lagi. Gunakan pencarian.</p>}
        </div>
        <button className="btn btn-primary" onClick={onClose}>TUTUP</button>
      </div>
    </Overlay>
  );
}
