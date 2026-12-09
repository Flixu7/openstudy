import { ArrowRight, CircleHelp, FolderOpen, Layers3 } from 'lucide-react';

export function StudyHero({ onStart }) {
  return (
    <section className="study-hero">
      <div>
        <div className="eyebrow"><span className="eyebrow-line" /> OPENSTUDY / NAUKA Z WŁASNYCH MATERIAŁÓW</div>
        <h1>Notatki, fiszki<br />i quizy z materiałów.</h1>
        <p>Import i edycja działają lokalnie. AI wywołuje tylko kliknięcie generowania.</p>
        <button className="button button-dark" onClick={onStart}>
          Otwórz materiały <ArrowRight size={16} />
        </button>
      </div>
    </section>
  );
}

const cards = [
  {
    title: 'Materiały',
    description: 'PDF, TXT, Markdown i CSV. Odczyt w przeglądarce.',
    icon: FolderOpen,
    tone: 'one',
    page: 'materials',
    countName: 'sources',
  },
  {
    title: 'Fiszki',
    description: 'Again / Good / Easy. Terminy powtórek lokalnie.',
    icon: Layers3,
    tone: 'two',
    page: 'flashcards',
    countName: 'due',
  },
  {
    title: 'Quizy',
    description: 'AI tworzy pytania; odpowiedzi sprawdzane lokalnie.',
    icon: CircleHelp,
    tone: 'three',
    page: 'quiz',
    countName: 'questions',
  },
];

function formatCount(name, count) {
  const form = (singular, few, many) => {
    if (count === 1) return singular;
    return count % 10 >= 2 && count % 10 <= 4 && (count % 100 < 12 || count % 100 > 14) ? few : many;
  };
  if (name === 'sources') return `${count} ${form('materiał', 'materiały', 'materiałów')}`;
  if (name === 'due') return `${count} ${form('fiszka do powtórki', 'fiszki do powtórki', 'fiszek do powtórki')}`;
  return `${count} ${form('pytanie', 'pytania', 'pytań')}`;
}

export function GradientCardShowcase({ onNavigate, counts }) {
  return (
    <section className="gradient-card-showcase" aria-label="Funkcje OpenStudy">
      {cards.map(({ title, description, icon: Icon, tone, page, countName }, index) => (
        <button
          className={`skew-card skew-card-${tone}`}
          key={page}
          onClick={() => onNavigate(page)}
          aria-label={`Otwórz ${title.toLowerCase()}: ${formatCount(countName, counts[countName])}`}
        >
          <span className="skew-card-panel" aria-hidden="true" />
          <span className="skew-card-glow" aria-hidden="true" />
          <span className="skew-card-float skew-card-float-one" aria-hidden="true" />
          <span className="skew-card-float skew-card-float-two" aria-hidden="true" />
          <span className="skew-card-content">
            <span className="skew-card-index">0{index + 1} / OPENSTUDY</span>
            <span className="skew-card-icon"><Icon size={20} /></span>
            <strong>{title}</strong>
            <small>{description}</small>
            <span className="skew-card-action">{formatCount(countName, counts[countName])} <ArrowRight size={15} /></span>
          </span>
        </button>
      ))}
    </section>
  );
}
