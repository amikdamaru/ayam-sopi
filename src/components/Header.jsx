import { CrownIcon, BookIcon, GearIcon, Leaf } from './Icons.jsx';

export default function Header({ crown, round, bookCount, onSettings, onBook }) {
  return (
    <header className="header">
      <div className="title-row">
        <Leaf className="leaf" />
        <h1 className="title">AYAM SOPI</h1>
        <Leaf className="leaf" flip />
        <button className="icon-btn settings-btn" onClick={onSettings} aria-label="Pengaturan">
          <GearIcon />
        </button>
      </div>
      <div className="stats-row">
        <div className="pill" aria-label={`Mahkota ${crown}`}>
          <CrownIcon className="pill-icon" />
          <span>{crown}</span>
        </div>
        <div className="pill pill-round">RONDE {round}</div>
        <button className="pill pill-btn" onClick={onBook} aria-label={`Buku ${bookCount} kata`}>
          <BookIcon className="pill-icon" />
          <span>{bookCount}</span>
        </button>
      </div>
    </header>
  );
}
