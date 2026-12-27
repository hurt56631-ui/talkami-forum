import { useEffect, useState } from 'react';
import { recordNavigationEvent } from './TalkamiNavigationDiagnostics';

export type TalkamiTab = 'learn' | 'jobs' | 'partners' | 'chat' | 'profile';
export type LearningRouteMode =
  | 'home' | 'spoken-book' | 'books' | 'book-library' | 'imported-book' | 'words' | 'speaking' | 'teacher'
  | 'patterns' | 'practice' | 'hsk' | 'pinyin'
  | 'word-favorites' | 'speaking-favorites';

export type BrowserRoute = {
  tab: TalkamiTab;
  mode: LearningRouteMode;
  pathname: string;
  zoneID?: number;
  lessonID?: string;
  categoryID?: string;
  itemID?: string;
  chapterID?: string;
  sceneID?: string;
  courseID?: string;
  hskLevel?: number;
  hskLessonID?: string;
  wordPackID?: string;
  importedBookID?: string;
  importedBookLessonID?: string;
  jobID?: string;
  jobAction?: 'apply' | 'filter' | 'publish';
  profileView?: string;
};

export const ROUTE_EVENT = 'talkami:route-change-v1';
const ROUTE_ACTIVE = '__TALKAMI_BROWSER_ROUTES_ACTIVE__';
const encode = (value: string) => encodeURIComponent(value);
const decode = (value: string): string => {
  try { return decodeURIComponent(value); } catch (_) { return ''; }
};

export function browserRoutesEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  if ((window as any).Telegram?.WebApp?.initData) return false;
  if ((window as any).__TAURI_IPC__ || (window as any).__POWERED_ELECTRON__) return false;
  if (new URLSearchParams(window.location.search).get('legacy') === '1') return false;
  return /^https?:$/.test(window.location.protocol);
}

export function browserRouterIsActive(): boolean {
  return browserRoutesEnabled() && Boolean((window as any)[ROUTE_ACTIVE]);
}

export function setBrowserRouterActive(active: boolean): void {
  if (typeof window === 'undefined') return;
  (window as any)[ROUTE_ACTIVE] = active;
}

// Preserve shared links created by the old hash sentinel. The old hash did
// not store a real lesson ID, so migrate only to the relevant module catalog.
export function legacyTalkamiHashPath(hash: string): string | null {
  const decoded = decode(hash.replace(/^#/, ''));
  if (!decoded.startsWith('talkami-')) return null;
  if (decoded.startsWith('talkami-learning-spoken-book')) return '/learn/spoken/60';
  if (decoded.startsWith('talkami-learning-patterns')) return '/learn/patterns';
  if (decoded.startsWith('talkami-learning-practice')) return '/learn/practice';
  if (decoded.startsWith('talkami-learning-books')) return '/learn/garment';
  if (decoded.startsWith('talkami-learning-words')) return '/learn/words';
  if (decoded.startsWith('talkami-learning-speaking')) return '/learn/speaking';
  return null;
}
export function spokenCatalogPath(): string { return '/learn/spoken/60'; }
export function spokenZonePath(zoneID: number): string {
  return '/learn/spoken/60/zone/' + String(zoneID).padStart(2, '0');
}
export function spokenLessonPath(zoneID: number, lessonID: string): string {
  return spokenZonePath(zoneID) + '/lesson/' + encode(lessonID);
}
export function hskCatalogPath(): string { return '/learn/hsk'; }
export function hskLevelPath(level: number): string { return hskCatalogPath() + '/level/' + level; }
export function hskLessonPath(level: number, lessonID: string): string {
  return hskLevelPath(level) + '/lesson/' + encode(lessonID);
}
export function garmentCatalogPath(): string { return '/learn/garment'; }
export function importedBookPath(id: string): string { return '/learn/books/local/' + encode(id); }
export function importedBookLessonPath(id: string, lessonID: string): string {
  return importedBookPath(id) + '/lesson/' + encode(lessonID);
}
export function garmentChapterPath(chapterID: string): string {
  return garmentCatalogPath() + '/chapter/' + encode(chapterID);
}
export function garmentScenePath(chapterID: string, sceneID: string): string {
  return garmentChapterPath(chapterID) + '/scene/' + encode(sceneID);
}
export function wordPackPath(packID: string): string {
  return '/learn/words/pack/' + encode(packID);
}
export function patternCatalogPath(): string { return '/learn/patterns'; }
export function patternCategoryPath(categoryID: string): string {
  return '/learn/patterns/category/' + encode(categoryID);
}
export function patternItemPath(categoryID: string, itemID: string): string {
  return patternCategoryPath(categoryID) + '/item/' + encode(itemID);
}
export function practiceCatalogPath(): string { return '/learn/practice'; }
export function practiceCoursePath(courseID: string): string {
  return '/learn/practice/course/' + encode(courseID);
}
export function practiceLessonPath(courseID: string, lessonID: string): string {
  return practiceCoursePath(courseID) + '/lesson/' + encode(lessonID);
}

export function readBrowserRoute(pathname: string = window.location.pathname): BrowserRoute {
  const raw = pathname.replace(/\/+$/, '') || '/';
  const parts = raw.split('/').filter(Boolean).map(decode);
  const [root, section, domain, id, third, fourth, fifth] = parts;
  const base: BrowserRoute = { tab: 'learn', mode: 'home', pathname: raw };
  if (root === 'jobs') {
    if (section === 'filter' || section === 'publish')
      return { ...base, tab: 'jobs', jobAction: section };
    return { ...base, tab: 'jobs', jobID: section || undefined,
      jobAction: domain === 'apply' ? 'apply' : undefined };
  }
  if (root === 'partners') return { ...base, tab: 'partners' };
  if (root === 'chat') return { ...base, tab: 'chat' };
  if (root === 'profile') return { ...base, tab: 'profile', profileView: section || undefined };
  if (root !== 'learn') return base;
  if (!section) return base;
  if (section === 'books' && domain === 'local' && /^userbook_[a-z0-9_-]{4,60}$/.test(id || '')) {
    if (!third && !fourth && !fifth) return { ...base, mode: 'imported-book', importedBookID: id };
    if (third === 'lesson' && /^(?:lesson_[0-9]{1,5}|part_[0-9]{1,5}|all)$/.test(fourth || '') && !fifth)
      return { ...base, mode: 'imported-book', importedBookID: id, importedBookLessonID: fourth };
  }
  if (section === 'books' && !domain) return { ...base, mode: 'book-library' };
  if (section === 'spoken' && domain === '60') {
    const zoneID = id === 'zone' && /^\d{1,2}$/.test(third || '') ? Number(third) : undefined;
    const lessonID = fourth === 'lesson' ? fifth : undefined;
    return { ...base, mode: 'spoken-book', zoneID, lessonID };
  }
  if (section === 'patterns') return {
    ...base, mode: 'patterns',
    categoryID: domain === 'category' ? id : undefined,
    itemID: third === 'item' ? fourth : undefined,
  };
  if (section === 'practice') return {
    ...base, mode: 'practice',
    courseID: domain === 'course' ? id : undefined,
    lessonID: third === 'lesson' ? fourth : undefined,
  };
  if (section === 'hsk') {
    const hskLevel = domain === 'level' && /^[1-6]$/.test(id || '') ? Number(id) : undefined;
    const hskLessonID = hskLevel && third === 'lesson'
      && /^hsk[1-6]_l\d{2,3}$/.test(fourth || '')
      && fourth?.startsWith('hsk' + hskLevel + '_') ? fourth : undefined;
    return { ...base, mode: 'hsk', hskLevel, hskLessonID };
  }
  if (section === 'words') return {
    ...base, mode: 'words',
    wordPackID: domain === 'pack' && id ? id : undefined,
  };
  if (section === 'garment') return {
    ...base, mode: 'books',
    chapterID: domain === 'chapter' ? id : undefined,
    sceneID: third === 'scene' ? fourth : undefined,
  };
  const known: LearningRouteMode[] = [
    'words', 'speaking', 'teacher', 'hsk', 'pinyin', 'word-favorites', 'speaking-favorites',
  ];
  if (known.includes(section as LearningRouteMode)) return { ...base, mode: section as LearningRouteMode };
  return base;
}

export function learningModePath(mode: LearningRouteMode): string {
  if (mode === 'home') return '/';
  if (mode === 'spoken-book') return spokenCatalogPath();
  if (mode === 'patterns') return patternCatalogPath();
  if (mode === 'practice') return practiceCatalogPath();
  if (mode === 'books') return '/learn/garment';
  if (mode === 'book-library' || mode === 'imported-book') return '/learn/books';
  return '/learn/' + mode;
}

export function parentBrowserPath(pathname: string = window.location.pathname): string {
  const route = readBrowserRoute(pathname);
  if (route.tab !== 'learn') {
    if (route.tab === 'profile' && route.profileView) return '/profile';
    if (route.tab === 'jobs' && route.jobAction === 'apply' && route.jobID)
      return '/jobs/' + encode(route.jobID);
    if (route.tab === 'jobs' && (route.jobID || route.jobAction)) return '/jobs';
    return '/';
  }
  if (route.mode === 'home') return '/';
  if (route.mode === 'imported-book') {
    if (route.importedBookID && route.importedBookLessonID) return importedBookPath(route.importedBookID);
    return '/learn/books';
  }
  if (route.mode === 'words' && route.wordPackID) return '/learn/words';
  if (route.mode === 'hsk') {
    if (route.hskLevel && route.hskLessonID) return hskLevelPath(route.hskLevel);
    if (route.hskLevel) return hskCatalogPath();
  }
  if (route.mode === 'spoken-book') {
    // The first real course category is zone 0 ("基础沟通").
    if (route.lessonID && route.zoneID !== undefined) return spokenZonePath(route.zoneID);
    if (route.zoneID !== undefined) return spokenCatalogPath();
  }
  if (route.mode === 'books') {
    if (route.sceneID && route.chapterID) return garmentChapterPath(route.chapterID);
    if (route.chapterID) return garmentCatalogPath();
  }
  if (route.mode === 'patterns') {
    if (route.itemID && route.categoryID) return patternCategoryPath(route.categoryID);
    if (route.categoryID) return patternCatalogPath();
  }
  if (route.mode === 'practice') {
    if (route.lessonID && route.courseID) return practiceCoursePath(route.courseID);
    if (route.courseID) return practiceCatalogPath();
  }
  return '/';
}

// The route owns the browser history; its URL is a stable, shareable pathname,
// never a temporary hash/sentinel. An arbitrary page reload restores this URL.
export function navigateBrowserRoute(path: string, options: { replace?: boolean } = {}): boolean {
  if (!browserRouterIsActive()) return false;
  if (!path.startsWith('/') || path.startsWith('//') || path.includes('?') || path.includes('#')) return false;
  if (window.location.pathname === path) return true;
  const from = window.location.pathname;
  const fromRoute = readBrowserRoute(from);
  const toRoute = readBrowserRoute(path);
  // Switching between HSK lessons replaces the current player only. Keep the
  // real grade-directory parent instead of pointing Back at the old lesson.
  const parent = options.replace && fromRoute.hskLessonID && toRoute.hskLessonID
    && fromRoute.hskLevel === toRoute.hskLevel
    ? String(window.history.state?.talkamiRouteParent || hskLevelPath(fromRoute.hskLevel!))
    : from;
  const next = { talkamiRouteV1: true, talkamiRouteParent: parent };
  try {
    if (options.replace) window.history.replaceState(next, '', path);
    else window.history.pushState(next, '', path);
    recordNavigationEvent('browser_route_v1', {
      from: readBrowserRoute(from).mode, to: readBrowserRoute(path).mode,
      replace: Boolean(options.replace),
    });
    window.dispatchEvent(new Event(ROUTE_EVENT));
    return true;
  } catch (_) {
    return false;
  }
}

// Browser Back goes to the previous actual navigation entry. If the current
// page was opened directly from a share link, replace it with its parent
// instead of navigating out of Talkami.
export function backBrowserRoute(fallbackParent?: string): boolean {
  if (!browserRouterIsActive()) return false;
  const state = window.history.state || {};
  const route = readBrowserRoute();
  // A book opened from the dedicated shelf should return to that shelf, not
  // unexpectedly jump all the way to the learning homepage.
  const cameFromShelf = state.talkamiRouteParent === '/learn/books'
    && (route.mode === 'spoken-book' && route.zoneID === undefined
      || route.mode === 'books' && route.chapterID === undefined);
  const parent = fallbackParent || (cameFromShelf ? '/learn/books' : parentBrowserPath());
  if (state.talkamiRouteV1 && state.talkamiRouteParent === parent) {
    window.history.back();
  } else {
    navigateBrowserRoute(parent, { replace: true });
  }
  return true;
}

export function useTalkamiBrowserRoute(): BrowserRoute {
  const [route, setRoute] = useState(() => readBrowserRoute());
  useEffect(() => {
    const update = () => setRoute((current) => {
      const next = readBrowserRoute();
      return next.pathname === current.pathname ? current : next;
    });
    window.addEventListener('popstate', update);
    window.addEventListener(ROUTE_EVENT, update);
    return () => {
      window.removeEventListener('popstate', update);
      window.removeEventListener(ROUTE_EVENT, update);
    };
  }, []);
  return route;
}
