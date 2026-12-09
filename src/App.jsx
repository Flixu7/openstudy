import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownToLine, ArrowLeft, ArrowRight, BookOpen, Check, CircleHelp,
  FileText, Flame, FolderOpen, GraduationCap, Layers3, Menu, NotebookPen, Pencil, Plus, Search,
  Settings, Sparkles, Upload, X,
} from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { GradientCardShowcase, StudyHero } from './components/ui/hero.jsx';
import { parseQuizletExport } from './lib/quizlet.js';

pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;
const STORAGE_KEY = 'openstudy.workspace.v1';
const navigation = [
  { id: 'home', label: 'Przegląd', icon: BookOpen },
  { id: 'materials', label: 'Materiały', icon: FolderOpen },
  { id: 'notes', label: 'Notatki', icon: NotebookPen },
  { id: 'flashcards', label: 'Fiszki', icon: Layers3 },
  { id: 'quiz', label: 'Quizy', icon: CircleHelp },
];
const starter = {
  materials: [], notes: [], cards: [], questions: [], activeMaterialId: null,
};

function readWorkspace() {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    return value && typeof value === 'object' ? { ...starter, ...value } : starter;
  } catch {
    return starter;
  }
}
function makeId() { return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`; }
function formatDate(date) {
  return new Intl.DateTimeFormat('pl-PL', { day: 'numeric', month: 'short' }).format(new Date(date));
}
function getErrorMessage(error) {
  if (error instanceof TypeError) return 'Nie można połączyć się z lokalnym serwerem. Sprawdź, czy aplikacja nadal działa.';
  return error instanceof Error ? error.message : 'Wystąpił nieoczekiwany błąd.';
}
async function readJsonResponse(response) {
  try {
    return await response.json();
  } catch {
    throw new Error('Serwer zwrócił nieprawidłową odpowiedź.');
  }
}
function getProvider(status) {
  if (status.provider === 'gemini' || status.provider === 'openai-compatible') return status.provider;
  try {
    const url = new URL(status.apiBaseUrl);
    if (url.hostname === 'generativelanguage.googleapis.com' && !url.pathname.includes('/openai')) return 'gemini';
  } catch {
    return 'openai-compatible';
  }
  return 'openai-compatible';
}

export default function App() {
  const [workspace, setWorkspace] = useState(readWorkspace);
  const [page, setPage] = useState('home');
  const [apiStatus, setApiStatus] = useState({ configured: false, provider: 'openai-compatible', model: 'gpt-4o-mini', apiBaseUrl: 'https://api.openai.com/v1', canReuseKey: false });
  const [activeMaterialId, setActiveMaterialId] = useState(workspace.activeMaterialId);
  const [toast, setToast] = useState('');
  const [generating, setGenerating] = useState('');
  const [generationError, setGenerationError] = useState('');
  const [mobileNav, setMobileNav] = useState(false);
  const [query, setQuery] = useState('');
  const [cardIndex, setCardIndex] = useState(0);
  const [showAnswer, setShowAnswer] = useState(false);
  const [quizIndex, setQuizIndex] = useState(0);
  const [selectedAnswer, setSelectedAnswer] = useState(null);
  const [quizDone, setQuizDone] = useState(0);
  const [settingsKey, setSettingsKey] = useState('');
  const [settingsProvider, setSettingsProvider] = useState('openai-compatible');
  const [settingsBase, setSettingsBase] = useState('https://api.openai.com/v1');
  const [settingsModel, setSettingsModel] = useState('gpt-4o-mini');
  const [settingsMessage, setSettingsMessage] = useState('');
  const [settingsBusy, setSettingsBusy] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [editForm, setEditForm] = useState({});
  const [quizletImportOpen, setQuizletImportOpen] = useState(false);
  const [quizletText, setQuizletText] = useState('');
  const [quizletError, setQuizletError] = useState('');
  const fileInput = useRef(null);
  const quizletFileInput = useRef(null);
  const textInput = useRef(null);

  useEffect(() => { localStorage.setItem(STORAGE_KEY, JSON.stringify(workspace)); }, [workspace]);
  useEffect(() => {
    fetch('/api/status').then((response) => {
      if (!response.ok) throw new Error('Nie udało się odczytać ustawień AI.');
      return readJsonResponse(response);
    }).then((status) => {
      setApiStatus(status);
      setSettingsProvider(getProvider(status));
      setSettingsBase(status.apiBaseUrl);
      setSettingsModel(status.model);
    }).catch(() => setApiStatus((status) => ({ ...status, serverOffline: true })));
  }, []);
  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(''), 3500);
    return () => clearTimeout(timer);
  }, [toast]);

  const activeMaterial = workspace.materials.find((material) => material.id === activeMaterialId);
  const visibleMaterials = workspace.materials.filter((material) => material.title.toLowerCase().includes(query.toLowerCase()));
  const dueCards = workspace.cards.filter((card) => !card.dueAt || new Date(card.dueAt) <= new Date())
    .sort((a, b) => new Date(a.dueAt || 0) - new Date(b.dueAt || 0));
  const currentCard = dueCards.length ? dueCards[cardIndex % dueCards.length] : null;
  const nextCardDue = workspace.cards.map((card) => new Date(card.dueAt)).filter((date) => !Number.isNaN(date.getTime())).sort((a, b) => a - b)[0];
  const currentQuestion = workspace.questions.length ? workspace.questions[quizIndex % workspace.questions.length] : null;
  const canReuseApiKey = apiStatus.canReuseKey && apiStatus.configured && settingsProvider === apiStatus.provider;
  const lastActivity = useMemo(() => [...workspace.notes, ...workspace.cards, ...workspace.questions]
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, 4), [workspace]);

  function updateWorkspace(updater) {
    setWorkspace((previous) => typeof updater === 'function' ? updater(previous) : updater);
  }
  function addMaterial(material) {
    updateWorkspace((previous) => ({ ...previous, materials: [material, ...previous.materials], activeMaterialId: material.id }));
    setActiveMaterialId(material.id);
    setPage('materials');
    setToast('Materiał dodany do Twojej biblioteki.');
  }
  async function importFiles(files) {
    for (const file of Array.from(files || [])) {
      try {
        let content;
        let pages;
        if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
          const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
          pages = [];
          for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
            const pageData = await pdf.getPage(pageNumber);
            pages.push((await pageData.getTextContent()).items.map((item) => item.str).join(' '));
          }
          content = pages.join('\n\n');
        } else if (file.type.startsWith('text/') || /\.(md|txt|csv)$/i.test(file.name)) {
          content = await file.text();
        } else {
          throw new Error('Obsługiwane pliki to PDF, TXT, Markdown i CSV.');
        }
        if (!content.trim()) throw new Error(`Nie udało się odczytać tekstu z pliku ${file.name}.`);
        addMaterial({ id: makeId(), title: file.name.replace(/\.[^.]+$/, ''), content, pages, createdAt: new Date().toISOString(), kind: file.name.toLowerCase().endsWith('.pdf') ? 'PDF' : 'Tekst' });
      } catch (error) {
        setToast(getErrorMessage(error));
      }
    }
  }
  async function saveApiSettings(event) {
    event.preventDefault();
    setSettingsBusy(true);
    setSettingsMessage('');
    try {
      const response = await fetch('/api/config', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: settingsKey, provider: settingsProvider, baseUrl: settingsBase, model: settingsModel }),
      });
      const data = await readJsonResponse(response);
      if (!response.ok) throw new Error(data.error || 'Nie udało się zapisać ustawień.');
      setApiStatus(data);
      setSettingsKey('');
      setSettingsMessage(data.configured ? 'Klucz działa w pamięci lokalnego serwera.' : 'Ustawienia zapisane. Dodaj klucz, aby włączyć AI.');
    } catch (error) { setSettingsMessage(getErrorMessage(error)); }
    finally { setSettingsBusy(false); }
  }
  async function clearApiKey() {
    setSettingsBusy(true);
    try {
      const response = await fetch('/api/config', { method: 'DELETE' });
      const status = await readJsonResponse(response);
      setApiStatus(status);
      setSettingsMessage('Klucz usunięty z pamięci lokalnego serwera.');
    } catch (error) { setSettingsMessage(getErrorMessage(error)); }
    finally { setSettingsBusy(false); }
  }
  function changeProvider(event) {
    const nextProvider = event.target.value;
    setSettingsProvider(nextProvider);
    if (nextProvider === 'gemini') {
      setSettingsBase('https://generativelanguage.googleapis.com/v1beta');
      setSettingsModel('gemini-4-hydrogen');
    } else {
      setSettingsBase('https://api.openai.com/v1');
      setSettingsModel('gpt-4o-mini');
    }
  }
  async function generate(type) {
    if (!activeMaterial) { setToast('Najpierw dodaj lub wybierz materiał do nauki.'); return; }
    if (!apiStatus.configured) { setToast('Dodaj klucz API w Ustawieniach, aby korzystać z AI.'); setPage('settings'); return; }
    setGenerationError('');
    setGenerating(type);
    try {
      const response = await fetch('/api/generate', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type, source: activeMaterial.content, pages: activeMaterial.pages }),
      });
      const data = await readJsonResponse(response);
      if (!response.ok) throw new Error(data.error || 'Generowanie nie powiodło się.');
      const now = new Date().toISOString();
      if (type === 'notes') {
        const note = { id: makeId(), title: data.result.title || activeMaterial.title, content: data.result.content || '', citations: data.result.citations || [], createdAt: now, materialId: activeMaterial.id };
        updateWorkspace((old) => ({ ...old, notes: [note, ...old.notes] }));
        setToast('Gotowe — notatka dodana do przeglądu.');
        setPage('home');
      } else {
        const items = (data.result.items || []).map((item) => ({ ...item, id: makeId(), createdAt: now, dueAt: now, intervalDays: 0, ease: 2.5, materialId: activeMaterial.id }));
        updateWorkspace((old) => ({ ...old, [type === 'flashcards' ? 'cards' : 'questions']: [...items, ...old[type === 'flashcards' ? 'cards' : 'questions']] }));
        setToast(type === 'flashcards' ? `${items.length} fiszek gotowych do nauki.` : `${items.length} pytań dodanych do quizu.`);
        setPage(type);
      }
    } catch (error) {
      setGenerationError(getErrorMessage(error));
    }
    finally { setGenerating(''); }
  }
  function exportWorkspace() {
    const blob = new Blob([JSON.stringify(workspace, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url; link.download = 'openstudy-materialy.json'; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function loadQuizletFile(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      if (file.size > 2_000_000) throw new Error('Plik eksportu nie może przekraczać 2 MB.');
      setQuizletText(await file.text());
      setQuizletError('');
    } catch (error) {
      setQuizletError(getErrorMessage(error));
    } finally {
      event.target.value = '';
    }
  }
  function importQuizletCards(event) {
    event.preventDefault();
    try {
      const importedCards = parseQuizletExport(quizletText);
      const now = new Date().toISOString();
      const cards = importedCards.map(({ front, back }) => ({
        id: makeId(),
        front,
        back,
        createdAt: now,
        dueAt: now,
        intervalDays: 0,
        ease: 2.5,
      }));
      updateWorkspace((old) => ({ ...old, cards: [...cards, ...old.cards] }));
      setCardIndex(0);
      setShowAnswer(false);
      setQuizletImportOpen(false);
      setQuizletText('');
      setQuizletError('');
      setToast(`Zaimportowano ${cards.length} fiszek z Quizlet.`);
    } catch (error) {
      setQuizletError(getErrorMessage(error));
    }
  }
  function removeMaterial(id) {
    updateWorkspace((old) => {
      const materials = old.materials.filter((item) => item.id !== id);
      return { ...old, materials, activeMaterialId: old.activeMaterialId === id ? materials[0]?.id || null : old.activeMaterialId };
    });
    if (activeMaterialId === id) setActiveMaterialId(workspace.materials.find((item) => item.id !== id)?.id || null);
    setToast('Materiał został usunięty.');
  }
  function reviewCard(rating) {
    if (!currentCard) return;
    const previousInterval = currentCard.intervalDays || 0;
    const ease = currentCard.ease || 2.5;
    const nextEase = rating === 'easy' ? Math.min(ease + 0.15, 3.2) : rating === 'again' ? Math.max(ease - 0.2, 1.3) : ease;
    const intervalDays = rating === 'again' ? 10 / (60 * 24)
      : rating === 'easy' ? Math.max(4, Math.ceil(Math.max(previousInterval, 1) * nextEase * 1.3))
        : previousInterval === 0 ? 1 : Math.ceil(previousInterval * ease);
    const dueAt = new Date(Date.now() + intervalDays * 24 * 60 * 60 * 1000).toISOString();
    updateWorkspace((old) => ({ ...old, cards: old.cards.map((card) => card.id === currentCard.id ? { ...card, dueAt, intervalDays, ease: nextEase, lastRating: rating } : card) }));
    setCardIndex(0);
    setShowAnswer(false);
    setToast(rating === 'again' ? 'Wrócimy do tej fiszki za 10 minut.' : `Fiszka zaplanowana na ${new Date(dueAt).toLocaleDateString('pl-PL')}.`);
  }
  function nextQuestion() {
    if (selectedAnswer === currentQuestion?.answer) setQuizDone((n) => n + 1);
    setQuizIndex((i) => (i + 1) % Math.max(workspace.questions.length, 1));
    setSelectedAnswer(null);
  }
  function beginEditing(item, kind) {
    setEditingItem({ item, kind });
    setEditForm(kind === 'quiz'
      ? { question: item.question, options: [...item.options], answer: item.answer, explanation: item.explanation || '' }
      : kind === 'card' ? { front: item.front, back: item.back } : { title: item.title, content: item.content });
  }
  function saveEdit(event) {
    event.preventDefault();
    const { item, kind } = editingItem;
    const collection = kind === 'note' ? 'notes' : kind === 'card' ? 'cards' : 'questions';
    const fields = kind === 'note' ? editForm : kind === 'card' ? editForm : {
      ...editForm,
      answer: Number(editForm.answer),
      options: editForm.options.map((option) => option.trim()),
    };
    updateWorkspace((old) => ({ ...old, [collection]: old[collection].map((entry) => entry.id === item.id ? { ...entry, ...fields } : entry) }));
    setEditingItem(null);
    setToast('Zmiany zostały zapisane.');
  }

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileNav ? 'sidebar-open' : ''}`}>
        <div className="brand"><div className="brand-mark"><GraduationCap size={21} /></div><span className="brand-name"><span>open</span><span>study</span></span><button className="icon-button mobile-close" onClick={() => setMobileNav(false)} aria-label="Zamknij menu"><X size={18} /></button></div>
        <div className="workspace-label">TWOJA PRZESTRZEŃ</div>
        <nav className="main-nav">
          {navigation.map(({ id, label, icon: Icon }) => <button key={id} className={`nav-item ${page === id ? 'active' : ''}`} onClick={() => { setPage(id); setMobileNav(false); }}><Icon size={18} /><span>{label}</span>{id === 'materials' && workspace.materials.length > 0 && <span className="nav-count">{workspace.materials.length}</span>}</button>)}
        </nav>
        <div className="sidebar-bottom">
          <div className="study-tip"><div className="tip-icon"><Sparkles size={16} /></div><strong>AI tylko na żądanie</strong><span>Wywoływane przy tworzeniu notatek, fiszek i quizów.</span></div>
          <button className={`nav-item ${page === 'settings' ? 'active' : ''}`} onClick={() => { setPage('settings'); setMobileNav(false); }}><Settings size={18} /><span>Ustawienia</span></button>
          <div className="profile"><div className="avatar">O</div><div><strong>Moje OpenStudy</strong><span>Osobista przestrzeń</span></div></div>
        </div>
      </aside>
      {mobileNav && <button className="nav-backdrop" onClick={() => setMobileNav(false)} aria-label="Zamknij menu" />}
      <main className="main-area">
        <header className="topbar"><button className="icon-button menu-button" onClick={() => setMobileNav(true)} aria-label="Otwórz menu"><Menu size={20} /></button><div className="breadcrumbs">Moja przestrzeń <span>/</span> <b>{navigation.find((item) => item.id === page)?.label || 'Ustawienia'}</b></div><div className="topbar-right"><span className={`connection-dot ${apiStatus.configured ? 'online' : ''}`} /><span className="connection-label">{apiStatus.configured ? 'AI na żądanie' : 'Tryb lokalny'}</span><button className="top-settings" onClick={() => setPage('settings')} aria-label="Ustawienia"><Settings size={17} /></button></div></header>
        <div className="page-content">
          {page === 'home' && <section>
            <StudyHero onStart={() => setPage('materials')} />
            <div className="stats-grid">
              <StatCard icon={FolderOpen} label="Materiały" value={workspace.materials.length} foot="Twoje źródła wiedzy" tint="mint" />
              <StatCard icon={Layers3} label="Fiszki" value={workspace.cards.length} foot="Gotowe do powtórki" tint="peach" />
              <StatCard icon={FileText} label="Notatki" value={workspace.notes.length} foot="Zebrane w jednym miejscu" tint="lavender" />
              <StatCard icon={Flame} label="Dni nauki" value={workspace.materials.length ? 1 : 0} foot="Buduj swój rytm" tint="yellow" />
            </div>
            <GradientCardShowcase
              onNavigate={setPage}
              counts={{ sources: workspace.materials.length, due: dueCards.length, questions: workspace.questions.length }}
            />
            <div className="home-columns">
              <div className="content-column">
                <section className="panel recent-panel"><div className="section-heading"><div><h2>Ostatnia aktywność</h2><p>Wróć do tego, nad czym pracujesz</p></div><button className="text-button" onClick={() => setPage('materials')}>Wszystkie materiały <ArrowRight size={15} /></button></div>
                  {lastActivity.length === 0 ? <EmptyState icon={BookOpen} title="Brak aktywności" text="Dodaj materiał, aby wygenerować notatki, fiszki lub pytania." action="Dodaj materiał" onClick={() => { setPage('materials'); textInput.current?.focus(); }} /> : <div className="activity-list">{lastActivity.map((item) => <button className="activity-row" key={item.id} onClick={() => beginEditing(item, item.front ? 'card' : item.question ? 'quiz' : 'note')}><div className={`activity-icon ${item.front ? 'peach' : item.question ? 'lavender' : 'mint'}`}>{item.front ? <Layers3 size={17} /> : item.question ? <CircleHelp size={17} /> : <FileText size={17} />}</div><div className="activity-text"><strong>{item.title || item.front || item.question}</strong><span>{item.front ? 'Fiszka · edytuj' : item.question ? 'Pytanie quizowe · edytuj' : 'Notatka · edytuj'}</span></div><small>{formatDate(item.createdAt)}</small><Pencil size={14} className="activity-arrow" /></button>)}</div>}
                </section>
                <section className="panel material-panel"><div className="section-heading"><div><h2>Twoje materiały</h2><p>Dodane pliki i teksty źródłowe</p></div><button className="text-button" onClick={() => setPage('materials')}>Zobacz wszystkie <ArrowRight size={15} /></button></div>{workspace.materials.length ? workspace.materials.slice(0, 3).map((material) => <button key={material.id} className={`material-mini ${activeMaterialId === material.id ? 'selected' : ''}`} onClick={() => { setActiveMaterialId(material.id); setWorkspace((old) => ({ ...old, activeMaterialId: material.id })); setPage('materials'); }}><div className="doc-icon"><FileText size={17} /></div><span><strong>{material.title}</strong><small>{material.kind} · {material.content.length.toLocaleString('pl-PL')} znaków</small></span><ArrowRight size={16} /></button>) : <div className="material-empty"><div className="empty-folder"><FolderOpen size={23} /></div><strong>Brak materiałów</strong><span>Dodaj plik PDF, TXT, Markdown, CSV lub wklej tekst.</span><button className="button button-outline small" onClick={() => setPage('materials')}><Plus size={15} /> Dodaj materiał</button></div>}</section>
              </div>
              <aside className="right-column">
                <div className="ai-card"><div className="ai-status"><span className={`connection-dot ${apiStatus.configured ? 'online' : ''}`} /> {apiStatus.configured ? 'AI na żądanie' : 'Asystent AI'}</div><strong>{apiStatus.configured ? 'AI tylko po Twoim kliknięciu.' : 'Ucz się po swojemu.'}</strong><p>{apiStatus.configured ? 'Używane wyłącznie do tworzenia notatek, fiszek i quizów.' : 'Dodaj własny klucz API, by generować materiały.'}</p><button className="text-button" onClick={() => setPage('settings')}>{apiStatus.configured ? 'Zarządzaj połączeniem' : 'Skonfiguruj AI'} <ArrowRight size={15} /></button></div>
              </aside>
            </div>
          </section>}

          {page === 'materials' && <section className="subpage subpage-materials">
            <div className="page-title-row"><div><div className="eyebrow"><span className="eyebrow-line" /> TWOJA BIBLIOTEKA</div><h1>Materiały <span>do nauki.</span></h1><p className="lead">Wszystko, czego potrzebujesz, w jednym spokojnym miejscu.</p></div><button className="button button-dark" onClick={() => document.getElementById('add-material')?.scrollIntoView({ behavior: 'smooth' })}><Plus size={17} /> Dodaj materiał</button></div>
            <div className="library-toolbar"><div className="search-field"><Search size={17} /><input placeholder="Szukaj w materiałach..." value={query} onChange={(event) => setQuery(event.target.value)} /></div><button className="button button-outline" onClick={exportWorkspace}><ArrowDownToLine size={16} /> Eksportuj</button></div>
            {visibleMaterials.length ? <div className="library-grid">{visibleMaterials.map((material) => <article className={`library-card ${activeMaterialId === material.id ? 'selected' : ''}`} key={material.id}><div className="library-card-top"><div className="doc-icon large"><FileText size={20} /></div><button className="icon-button remove-button" onClick={() => removeMaterial(material.id)} aria-label={`Usuń ${material.title}`}><X size={16} /></button></div><h3>{material.title}</h3><p>{material.content.slice(0, 150)}{material.content.length > 150 ? '…' : ''}</p><div className="library-card-meta"><span>{material.kind}</span><span>{formatDate(material.createdAt)}</span><span>{material.content.length.toLocaleString('pl-PL')} znaków</span></div><button className="button button-outline full-width" onClick={() => { setActiveMaterialId(material.id); updateWorkspace((old) => ({ ...old, activeMaterialId: material.id })); }}>Użyj do nauki <ArrowRight size={15} /></button></article>)}</div> : <EmptyState icon={FolderOpen} title={query ? 'Nie znaleziono materiałów' : 'Zacznij od własnych materiałów'} text={query ? 'Spróbuj zmienić frazę wyszukiwania.' : 'Wklej notatki lub zaimportuj plik tekstowy albo PDF. Twoje pliki są przetwarzane lokalnie.'} />}
            <div className="add-material-grid" id="add-material"><div className="panel add-text-card"><div className="section-heading"><div><h2>Wklej tekst</h2><p>Notatki, fragment podręcznika lub własne streszczenie.</p></div><div className="add-card-icon mint"><FileText size={18} /></div></div><textarea ref={textInput} id="new-material-text" placeholder="Wklej lub wpisz tutaj materiał, z którego chcesz się uczyć..." /><div className="add-text-bottom"><input id="new-material-title" placeholder="Nazwa materiału" /><button className="button button-dark small" onClick={() => { const content = document.getElementById('new-material-text').value.trim(); const title = document.getElementById('new-material-title').value.trim() || 'Nowy materiał'; if (!content) { setToast('Wklej tekst, aby dodać materiał.'); return; } addMaterial({ id: makeId(), title, content, createdAt: new Date().toISOString(), kind: 'Tekst' }); document.getElementById('new-material-text').value = ''; document.getElementById('new-material-title').value = ''; }}><Plus size={15} /> Dodaj</button></div></div>
              <div className="panel upload-card">
                <div className="section-heading"><div><h2>Importuj plik</h2><p>PDF, TXT, Markdown lub CSV.</p></div><div className="add-card-icon peach"><Upload size={18} /></div></div>
                <button
                  type="button"
                  className="dropzone"
                  onClick={() => fileInput.current?.click()}
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={(event) => { event.preventDefault(); importFiles(event.dataTransfer.files); }}
                >
                  <div className="upload-round"><Upload size={19} /></div>
                  <strong>Wybierz plik lub przeciągnij go tutaj</strong>
                  <span>Pliki są odczytywane w przeglądarce — nie trafiają na serwer.</span>
                  <span className="file-types">PDF · TXT · MD · CSV</span>
                </button>
                <input ref={fileInput} type="file" accept=".pdf,.txt,.md,.csv,text/plain,text/markdown,text/csv,application/pdf" multiple hidden onChange={(event) => importFiles(event.target.files)} />
              </div>
            </div>
            {activeMaterial && <section className="panel selected-material-panel"><div className="selected-material-top"><div><span className="eyebrow"><span className="eyebrow-line" /> WYBRANY MATERIAŁ</span><h2>{activeMaterial.title}</h2><p>{activeMaterial.content.length.toLocaleString('pl-PL')} znaków · {activeMaterial.kind}</p></div><button className="button button-outline small" onClick={() => exportWorkspace()}><ArrowDownToLine size={15} /> Eksportuj dane</button></div><div className="generation-actions"><button className="generation-button" onClick={() => generate('notes')} disabled={Boolean(generating)}><span className="gen-icon mint"><FileText size={18} /></span><span><strong>Stwórz notatki</strong><small>Syntetyczne, uporządkowane podsumowanie</small></span><span className="gen-go">{generating === 'notes' ? <span className="spinner" /> : <ArrowRight size={16} />}</span></button><button className="generation-button" onClick={() => generate('flashcards')} disabled={Boolean(generating)}><span className="gen-icon peach"><Layers3 size={18} /></span><span><strong>Stwórz fiszki</strong><small>Pytania i odpowiedzi do aktywnej nauki</small></span><span className="gen-go">{generating === 'flashcards' ? <span className="spinner" /> : <ArrowRight size={16} />}</span></button><button className="generation-button" onClick={() => generate('quiz')} disabled={Boolean(generating)}><span className="gen-icon lavender"><CircleHelp size={18} /></span><span><strong>Stwórz quiz</strong><small>Sprawdź, co już pamiętasz</small></span><span className="gen-go">{generating === 'quiz' ? <span className="spinner" /> : <ArrowRight size={16} />}</span></button></div>{generating && <div className="generation-progress" role="status" aria-live="polite"><span>Tworzenie {generating === 'notes' ? 'notatek' : generating === 'flashcards' ? 'fiszek' : 'quizu'}…</span><div className="generation-progress-track" role="progressbar" aria-label="Generowanie w toku"><span /></div></div>}{generationError && <div className="generation-error" role="alert"><span>{generationError}</span><button className="icon-button" aria-label="Zamknij komunikat o błędzie" onClick={() => setGenerationError('')}><X size={15} /></button></div>}<div className="inline-notice"><Sparkles size={16} /><span>{apiStatus.configured ? 'AI zostanie użyte tylko po kliknięciu jednej z akcji tworzenia.' : <>Generowanie wymaga klucza API. <button onClick={() => setPage('settings')}>Skonfiguruj AI w Ustawieniach</button></>}</span></div></section>}
          </section>}

          {page === 'notes' && <section className="subpage subpage-notes"><div className="page-title-row"><div><div className="eyebrow"><span className="eyebrow-line" /> TWOJA WIEDZA</div><h1>Twoje <span>notatki.</span></h1><p className="lead">Przeglądaj i poprawiaj notatki wygenerowane z materiałów.</p></div><div className="study-count"><NotebookPen size={17} /> {workspace.notes.length} notatek</div></div>{workspace.notes.length ? <div className="notes-list">{workspace.notes.map((note) => <article className="panel note-card" key={note.id}><div className="note-card-heading"><div><h2>{note.title}</h2><p>{workspace.materials.find((material) => material.id === note.materialId)?.title || 'Materiał źródłowy'} · {formatDate(note.createdAt)}</p></div><button className="button button-outline small" onClick={() => beginEditing(note, 'note')}><Pencil size={14} /> Edytuj notatkę</button></div><div className="note-content">{note.content}</div><SourceEvidence citations={note.citations} /></article>)}</div> : <div className="panel"><EmptyState icon={NotebookPen} title="Nie masz jeszcze notatek" text="Wybierz materiał, a asystent przygotuje zwięzłe podsumowanie." action="Przejdź do materiałów" onClick={() => setPage('materials')} /></div>}</section>}

          {page === 'flashcards' && <section className="subpage subpage-flashcards">
            <div className="page-title-row">
              <div><div className="eyebrow"><span className="eyebrow-line" /> AKTYWNA NAUKA</div><h1>Powtórz <span>fiszki.</span></h1><p className="lead">Przypominaj sobie, zamiast tylko czytać.</p></div>
              <div className="flashcards-heading-actions">
                <div className="study-count"><Layers3 size={17} /> {dueCards.length} do powtórki</div>
                <button className="button button-outline" type="button" onClick={() => { setQuizletImportOpen(true); setQuizletError(''); }}><Upload size={15} /> Importuj z Quizlet</button>
              </div>
            </div>
            {currentCard ? <div className="practice-wrap"><div className="practice-meta"><span>{currentCard.materialId && workspace.materials.find((m) => m.id === currentCard.materialId)?.title || 'Twoja talia'}</span><span>{cardIndex + 1} / {dueCards.length} dziś</span></div><button className={`flashcard ${showAnswer ? 'flipped' : ''}`} onClick={() => setShowAnswer((visible) => !visible)}><span className="card-kicker">{showAnswer ? 'ODPOWIEDŹ' : 'PYTANIE'}</span><strong>{showAnswer ? currentCard.back : currentCard.front}</strong><span className="flip-hint"><ArrowDownToLine size={14} /> Kliknij, aby {showAnswer ? 'wrócić do pytania' : 'zobaczyć odpowiedź'}</span></button><SourceEvidence citation={currentCard.citation} /><div className="practice-controls">{showAnswer ? <><button className="button button-outline rating-again" onClick={() => reviewCard('again')}>Again <small>10 min</small></button><button className="button button-outline rating-good" onClick={() => reviewCard('good')}>Good <small>{currentCard.intervalDays ? `${Math.ceil(currentCard.intervalDays * (currentCard.ease || 2.5))} dni` : '1 dzień'}</small></button><button className="button button-dark rating-easy" onClick={() => reviewCard('easy')}>Easy <small>{Math.max(4, Math.ceil(Math.max(currentCard.intervalDays || 0, 1) * (currentCard.ease || 2.5) * 1.3))} dni</small></button></> : <><button className="button button-outline" onClick={() => beginEditing(currentCard, 'card')}><Pencil size={14} /> Edytuj</button><span className="rating-prompt">Odkryj odpowiedź, a potem oceń powtórkę.</span></>}</div></div> : workspace.cards.length ? <div className="panel"><EmptyState icon={Check} title="Wszystko na dziś!" text={nextCardDue ? `Następna powtórka: ${new Date(nextCardDue).toLocaleString('pl-PL', { dateStyle: 'medium', timeStyle: 'short' })}. Wróć, gdy fiszki będą gotowe.` : 'Wróć później, aby kontynuować powtórki.'} /></div> : <div className="panel"><EmptyState icon={Layers3} title="Twoja talia jest jeszcze pusta" text="Wybierz materiał i wygeneruj fiszki albo zaimportuj eksport z Quizlet." action="Przejdź do materiałów" onClick={() => setPage('materials')} /></div>}
          </section>}

          {page === 'quiz' && <section className="subpage subpage-quiz"><div className="page-title-row"><div><div className="eyebrow"><span className="eyebrow-line" /> SPRAWDŹ SIĘ</div><h1>Krótki <span>quiz.</span></h1><p className="lead">Bez presji — pomyłki też pomagają się uczyć.</p></div><div className="study-count"><CircleHelp size={17} /> {workspace.questions.length} pytań</div></div>{currentQuestion ? <div className="practice-wrap quiz-wrap"><div className="practice-meta"><span>PYTANIE {quizIndex + 1} / {workspace.questions.length}</span><span>Poprawne: {quizDone}</span></div><div className="quiz-card"><h2>{currentQuestion.question}</h2><div className="answer-list">{currentQuestion.options?.map((option, index) => <button key={index} disabled={selectedAnswer !== null} onClick={() => setSelectedAnswer(index)} className={`answer-option ${selectedAnswer === index ? (index === currentQuestion.answer ? 'correct' : 'incorrect') : selectedAnswer !== null && index === currentQuestion.answer ? 'correct' : ''}`}><span className="answer-letter">{String.fromCharCode(65 + index)}</span>{option}{selectedAnswer !== null && index === currentQuestion.answer && <Check size={17} className="answer-check" />}</button>)}</div><SourceEvidence citation={currentQuestion.citation} />{selectedAnswer !== null && <div className="quiz-explanation"><strong>{selectedAnswer === currentQuestion.answer ? 'Dobra odpowiedź!' : 'Tym razem nie.'}</strong> {currentQuestion.explanation}</div>}<div className="quiz-footer"><button className="button button-outline" onClick={() => beginEditing(currentQuestion, 'quiz')}><Pencil size={14} /> Edytuj pytanie</button><button className="button button-dark quiz-next" disabled={selectedAnswer === null} onClick={nextQuestion}>Następne pytanie <ArrowRight size={16} /></button></div></div></div> : <div className="panel"><EmptyState icon={CircleHelp} title="Quiz czeka na pytania" text="Wybierz materiał, a asystent przygotuje krótki quiz." action="Przejdź do materiałów" onClick={() => setPage('materials')} /></div>}</section>}

          {page === 'settings' && <section className="subpage subpage-settings">
            <div className="page-title-row settings-title">
              <div>
                <div className="eyebrow"><span className="eyebrow-line" /> TWOJE PREFERENCJE</div>
                <h1>Ustawienia <span>AI.</span></h1>
                <p className="lead">Połącz własny model i ucz się na swoich zasadach.</p>
              </div>
            </div>
            <div className="settings-layout">
              <div className="panel settings-panel">
                <div className="settings-heading">
                  <div className="settings-ai-icon"><Sparkles size={20} /></div>
                  <div>
                    <h2>Asystent AI</h2>
                    <p>OpenAI-compatible lub Google Gemini. AI działa tylko po kliknięciu generowania.</p>
                  </div>
                  <span className={`status-badge ${apiStatus.configured ? 'ready' : ''}`}><i /> {apiStatus.configured ? 'Połączono' : 'Niepołączono'}</span>
                </div>
                <form onSubmit={saveApiSettings}>
                  <label className="field-label" htmlFor="api-provider">Dostawca AI</label>
                  <select className="settings-input" id="api-provider" value={settingsProvider} onChange={changeProvider}>
                    <option value="openai-compatible">OpenAI-compatible</option>
                    <option value="gemini">Google Gemini</option>
                  </select>
                  <label className="field-label" htmlFor="api-key">Klucz API</label>
                  <div className="key-entry">
                    <input
                      id="api-key"
                      type="password"
                      autoComplete="new-password"
                      placeholder={apiStatus.configured ? '••••••••••••••••  Klucz jest aktywny' : settingsProvider === 'gemini' ? 'Klucz z Google AI Studio' : 'sk-...'}
                      value={settingsKey}
                      onChange={(event) => setSettingsKey(event.target.value)}
                    />
                    <span className="key-lock"><Settings size={15} /></span>
                  </div>
                  <div className="field-help">
                    {canReuseApiKey ? 'Pozostaw puste, aby zachować aktywny klucz.' : 'Klucz nie jest zapisywany w przeglądarce ani na dysku.'}
                  </div>
                  <label className="field-label" htmlFor="api-base">Adres API</label>
                  <input className="settings-input" id="api-base" type="url" value={settingsBase} onChange={(event) => setSettingsBase(event.target.value)} required />
                  <label className="field-label" htmlFor="api-model">Model</label>
                  <input className="settings-input" id="api-model" value={settingsModel} onChange={(event) => setSettingsModel(event.target.value)} placeholder={settingsProvider === 'gemini' ? 'gemini-4-hydrogen' : 'gpt-4o-mini'} required />
                  <div className="settings-actions">
                    <button className="button button-dark" type="submit" disabled={settingsBusy || (!settingsKey.trim() && !canReuseApiKey)}>
                      {settingsBusy ? <span className="spinner" /> : <Check size={16} />} Zapisz ustawienia
                    </button>
                    {apiStatus.configured && <button className="button button-outline" type="button" onClick={clearApiKey} disabled={settingsBusy}><X size={15} /> Usuń klucz</button>}
                  </div>
                  {settingsMessage && <div className={`form-message ${settingsMessage.includes('nie udało') || settingsMessage.includes('błąd') ? 'error' : ''}`}>{settingsMessage}</div>}
                </form>
              </div>
              <aside className="privacy-card">
                <div className="privacy-icon"><Settings size={17} /></div>
                <h3>Twoje dane, Twoje zasady.</h3>
                <p>Klucz API jest przechowywany wyłącznie w pamięci lokalnego serwera i znika po jego ponownym uruchomieniu. Nie trafia do localStorage ani plików.</p>
                <p>AI wywołujemy tylko przy tworzeniu notatek, fiszek lub quizu. Import, edycja, wyszukiwanie, powtórki, sprawdzanie odpowiedzi i eksport działają lokalnie.</p>
                <div className="privacy-divider" />
                <div className="privacy-line"><Check size={15} /> Materiały zostają w tej przeglądarce</div>
                <div className="privacy-line"><Check size={15} /> Pliki są przetwarzane lokalnie</div>
                <div className="privacy-line"><Check size={15} /> Brak klucza? Możesz dodawać treści ręcznie</div>
                <div className="local-only-label"><span className="connection-dot online" /> Uruchomiono tylko na tym urządzeniu</div>
              </aside>
            </div>
            <section className="panel export-panel">
              <div className="export-icon"><ArrowDownToLine size={18} /></div>
              <div>
                <h3>Eksport i kopia zapasowa</h3>
                <p>Pobierz swoje materiały, notatki, fiszki i pytania jako plik JSON.</p>
              </div>
              <button className="button button-outline" type="button" onClick={exportWorkspace}>Eksportuj dane <ArrowDownToLine size={15} /></button>
            </section>
          </section>}
        </div>
        <footer className="footer"><span>openstudy</span><button onClick={() => setPage('settings')}>Prywatność i ustawienia</button></footer>
      </main>
      {quizletImportOpen && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setQuizletImportOpen(false); }}><section className="edit-modal quizlet-import-modal" role="dialog" aria-modal="true" aria-labelledby="quizlet-import-title"><div className="edit-modal-heading"><div><div className="eyebrow"><span className="eyebrow-line" /> IMPORT FISZEK</div><h2 id="quizlet-import-title">Importuj z Quizlet</h2></div><button className="icon-button" type="button" onClick={() => setQuizletImportOpen(false)} aria-label="Zamknij"><X size={18} /></button></div><form className="editor-form" onSubmit={importQuizletCards}><p className="quizlet-import-help">W Quizlet wybierz eksport z tabulatorem między pojęciem a definicją i nowym wierszem między fiszkami. Wklej tekst albo wczytaj plik TXT, TSV lub CSV.</p><label className="field-label" htmlFor="quizlet-export">Eksport zestawu</label><textarea id="quizlet-export" className="editor-textarea quizlet-import-textarea" value={quizletText} onChange={(event) => { setQuizletText(event.target.value); setQuizletError(''); }} placeholder={'Pojęcie\\tDefinicja\\nmitochondrium\\tprodukuje energię'} /><div className="quizlet-import-file"><button className="button button-outline small" type="button" onClick={() => quizletFileInput.current?.click()}><Upload size={15} /> Wczytaj plik</button><span>Obsługiwane: TXT, TSV, CSV (maks. 2 MB)</span><input ref={quizletFileInput} type="file" accept=".txt,.tsv,.csv,text/plain,text/csv,text/tab-separated-values" hidden onChange={loadQuizletFile} /></div>{quizletError && <div className="form-message error" role="alert">{quizletError}</div>}<div className="edit-modal-actions"><button className="button button-outline" type="button" onClick={() => setQuizletImportOpen(false)}>Anuluj</button><button className="button button-dark" type="submit"><Check size={15} /> Importuj fiszki</button></div></form></section></div>}
      {editingItem && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setEditingItem(null); }}><section className="edit-modal" role="dialog" aria-modal="true" aria-labelledby="edit-title"><div className="edit-modal-heading"><div><div className="eyebrow"><span className="eyebrow-line" /> TWOJE MATERIAŁY</div><h2 id="edit-title">{editingItem.kind === 'note' ? 'Edytuj notatkę' : editingItem.kind === 'card' ? 'Edytuj fiszkę' : 'Edytuj pytanie'}</h2></div><button className="icon-button" onClick={() => setEditingItem(null)} type="button" aria-label="Zamknij"><X size={18} /></button></div><form className="editor-form" onSubmit={saveEdit}>{editingItem.kind === 'note' ? <><label className="field-label" htmlFor="edit-title-field">Tytuł</label><input id="edit-title-field" className="settings-input" value={editForm.title || ''} onChange={(event) => setEditForm({ ...editForm, title: event.target.value })} required /><label className="field-label" htmlFor="edit-content-field">Treść notatki</label><textarea id="edit-content-field" className="editor-textarea" value={editForm.content || ''} onChange={(event) => setEditForm({ ...editForm, content: event.target.value })} required /></> : editingItem.kind === 'card' ? <><label className="field-label" htmlFor="edit-front">Pytanie</label><textarea id="edit-front" className="editor-textarea compact" value={editForm.front || ''} onChange={(event) => setEditForm({ ...editForm, front: event.target.value })} required /><label className="field-label" htmlFor="edit-back">Odpowiedź</label><textarea id="edit-back" className="editor-textarea compact" value={editForm.back || ''} onChange={(event) => setEditForm({ ...editForm, back: event.target.value })} required /></> : <><label className="field-label" htmlFor="edit-question">Pytanie</label><textarea id="edit-question" className="editor-textarea compact" value={editForm.question || ''} onChange={(event) => setEditForm({ ...editForm, question: event.target.value })} required />{(editForm.options || []).map((option, index) => <div key={index}><label className="field-label" htmlFor={`edit-option-${index}`}>Odpowiedź {String.fromCharCode(65 + index)}</label><input id={`edit-option-${index}`} className="settings-input" value={option} onChange={(event) => setEditForm((old) => ({ ...old, options: old.options.map((value, optionIndex) => optionIndex === index ? event.target.value : value) }))} required /></div>)}<label className="field-label" htmlFor="edit-answer">Poprawna odpowiedź</label><select id="edit-answer" className="settings-input" value={editForm.answer ?? 0} onChange={(event) => setEditForm({ ...editForm, answer: Number(event.target.value) })}>{(editForm.options || []).map((_, index) => <option key={index} value={index}>{String.fromCharCode(65 + index)}</option>)}</select><label className="field-label" htmlFor="edit-explanation">Wyjaśnienie</label><textarea id="edit-explanation" className="editor-textarea compact" value={editForm.explanation || ''} onChange={(event) => setEditForm({ ...editForm, explanation: event.target.value })} /></>}{editingItem.item.citations?.length > 0 && <SourceEvidence citations={editingItem.item.citations} />}{editingItem.item.citation && <SourceEvidence citation={editingItem.item.citation} />}<div className="edit-modal-actions"><button className="button button-outline" type="button" onClick={() => setEditingItem(null)}>Anuluj</button><button className="button button-dark" type="submit"><Check size={15} /> Zapisz zmiany</button></div></form></section></div>}
      {toast && <div className="toast"><span className="toast-check"><Check size={15} /></span>{toast}<button onClick={() => setToast('')} aria-label="Zamknij"><X size={16} /></button></div>}
    </div>
  );
}

function StatCard({ icon: Icon, label, value, foot, tint }) {
  return <article className="stat-card"><div className={`stat-icon ${tint}`}><Icon size={17} /></div><span className="stat-label">{label}</span><strong className="stat-value">{value}</strong><span className="stat-foot">{foot}</span></article>;
}
function EmptyState({ icon: Icon, title, text, action, onClick }) {
  return <div className="empty-state"><div className="empty-state-icon"><Icon size={22} /></div><h3>{title}</h3><p>{text}</p>{action && <button className="button button-outline small" onClick={onClick}>{action} <ArrowRight size={15} /></button>}</div>;
}
function SourceEvidence({ citation, citations }) {
  const entries = citations || (citation ? [citation] : []);
  if (!entries.length) return null;
  return <div className="source-evidence"><span className="source-label">ŹRÓDŁO</span>{entries.map((entry, index) => <p key={`${entry.page || 'text'}-${index}`}><span>„{entry.quote}”</span>{entry.page ? <small>s. {entry.page}</small> : <small>fragment materiału</small>}</p>)}</div>;
}
