# OpenStudy

OpenStudy is a local-first study workspace for turning your own text and PDFs into editable, source-linked notes, flashcards, and quizzes. Flashcards use a lightweight Again/Good/Easy review schedule.

## Run locally

Requirements: Node.js 20+ and npm.

```bash
npm install
npm run dev
```

Open **http://127.0.0.1:5173**. The app binds to localhost; it is not deployed publicly.

## AI setup

Open **Settings** in the app and choose **Google Gemini** or an **OpenAI-compatible** provider. Enter the API key and model; provider defaults can be edited. Gemini uses the native `generateContent` API. The key is held only in the local Node server's memory and is cleared when that server restarts. It is not stored in browser storage, files, or API responses.

AI is called only when you explicitly request generated notes, flashcards, or a quiz. Importing and processing files, editing and searching materials, reviewing flashcards, checking quiz answers, and exporting your workspace run locally. The source text is sent to your selected provider only for those generation requests.

## UI components

Reusable UI components live in `src/components/ui`; shared styles are in `src/styles.css`. The app currently uses React JSX and plain CSS, not shadcn/ui, Tailwind, or TypeScript. The dashboard's skewed gradient cards are implemented in the existing stack and use the project's Lucide icons; they require no external images.

To migrate this Vite app to shadcn/ui, run `npx shadcn@latest init` and configure the UI alias to `@/components/ui` (usually `src/components/ui`). Tailwind and TypeScript are not installed; add them as part of that migration with `npm install -D tailwindcss @tailwindcss/vite typescript @types/react @types/react-dom`, configure Tailwind in Vite and CSS, then migrate JSX files to TSX incrementally. Keeping generated primitives in `src/components/ui` makes shadcn updates and imports predictable; the folder is a convention, not a React requirement.

## Data and files

Materials, notes, flashcards, and quiz questions are stored in this browser's local storage. PDF text extraction runs in the browser. Use **Export** in the library or settings to download a JSON backup. Supported material imports: PDF, TXT, Markdown, and CSV. Import Quizlet sets from the flashcards page by pasting or loading the set's tab-separated (or CSV) export; imports stay in the browser and do not connect to Quizlet.

## Production build

```bash
npm run build
npm test
```

## License

MIT. See [LICENSE](./LICENSE).
