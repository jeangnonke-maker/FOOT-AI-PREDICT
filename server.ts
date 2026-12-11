import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type {
  CompetitionInfo,
  FootballMatch,
  MatchDetailResponse,
  MatchPredictionModel,
  TeamStandingStats,
} from './src/types/football.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const FOOTBALL_DATA_BASE = 'https://api.football-data.org/v4';
const ALLOWED_COMPETITION_CODES = new Set([
  'PL',
  'FL1',
  'PD',
  'BL1',
  'SA',
  'CL',
  'ELC',
  'DED',
  'PPL',
  'BSA',
  'CLI',
  'EC',
  'WC',
]);

interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}

const cache = new Map<string, CacheEntry<unknown>>();
const inflight = new Map<string, Promise<unknown>>();

function getCached<T>(key: string): T | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    return null;
  }
  return entry.data as T;
}

function getStaleCached<T>(key: string): T | null {
  const entry = cache.get(key);
  return entry ? (entry.data as T) : null;
}

function setCached<T>(key: string, data: T, ttlMs: number): void {
  cache.set(key, {
    data,
    expiresAt: Date.now() + ttlMs,
  });
}

function getApiKey(): string {
  return (process.env.FOOTBALL_DATA_API_KEY || '').trim();
}

async function fetchFootballData<T>(apiPath: string, ttlMs: number): Promise<T> {
  const cached = getCached<T>(apiPath);
  if (cached) return cached;

  const existingPromise = inflight.get(apiPath);
  if (existingPromise) {
    return existingPromise as Promise<T>;
  }

  const apiKey = getApiKey();
  if (!apiKey) {
    const err = new Error('FOOTBALL_DATA_API_KEY_NOT_CONFIGURED');
    (err as Error & { statusCode?: number }).statusCode = 503;
    throw err;
  }

  const requestPromise = (async () => {
    try {
      const response = await fetch(`${FOOTBALL_DATA_BASE}${apiPath}`, {
        headers: {
          'X-Auth-Token': apiKey,
          Accept: 'application/json',
        },
      });

      if (response.status === 429) {
        const stale = getStaleCached<T>(apiPath);
        if (stale) return stale;
        const err = new Error(
          'Limite temporaire de requêtes Football-Data.org atteinte. Réessaie dans quelques secondes.',
        );
        (err as Error & { statusCode?: number }).statusCode = 429;
        throw err;
      }

      if (!response.ok) {
        const bodyText = await response.text().catch(() => '');
        const stale = getStaleCached<T>(apiPath);
        if (stale && response.status >= 500) return stale;
        const err = new Error(
          `Erreur Football-Data.org (${response.status})${bodyText ? `: ${bodyText.slice(0, 180)}` : ''}`,
        );
        (err as Error & { statusCode?: number }).statusCode = response.status;
        throw err;
      }

      const data = (await response.json()) as T;
      setCached(apiPath, data, ttlMs);
      return data;
    } finally {
      inflight.delete(apiPath);
    }
  })();

  inflight.set(apiPath, requestPromise);
  return requestPromise;
}

function poissonProbability(lambda: number, goals: number): number {
  let factorial = 1;
  for (let i = 2; i <= goals; i++) factorial *= i;
  return (Math.pow(lambda, goals) * Math.exp(-lambda)) / factorial;
}

function parseFormBonus(form?: string | null): number {
  if (!form) return 0;
  const tokens = form
    .split(',')
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean)
    .slice(-5);
  if (tokens.length === 0) return 0;
  let score = 0;
  for (const t of tokens) {
    if (t === 'W') score += 1;
    else if (t === 'D') score += 0.35;
  }
  return (score / tokens.length - 0.5) * 0.25;
}

function computeMatchPrediction(
  homeTeamId: number,
  awayTeamId: number,
  standingsMap: Map<number, TeamStandingStats>,
  homeName: string,
  awayName: string,
): MatchPredictionModel {
  const homeStats = standingsMap.get(homeTeamId) || null;
  const awayStats = standingsMap.get(awayTeamId) || null;

  let lambdaHome = 1.48;
  let lambdaAway = 1.12;
  let basis = 'Modèle statistique de base (domicile + avantage terrain)';

  if (homeStats && awayStats && homeStats.playedGames > 0 && awayStats.playedGames > 0) {
    const homeAttack = homeStats.goalsFor / homeStats.playedGames;
    const homeDefenseConceded = homeStats.goalsAgainst / homeStats.playedGames;
    const awayAttack = awayStats.goalsFor / awayStats.playedGames;
    const awayDefenseConceded = awayStats.goalsAgainst / awayStats.playedGames;

    const homeFormAdj = parseFormBonus(homeStats.form);
    const awayFormAdj = parseFormBonus(awayStats.form);

    // Home advantage +12%, clamped to realistic football xG bounds
    const rawHome = ((homeAttack + awayDefenseConceded) / 2) * 1.12 + homeFormAdj;
    const rawAway = ((awayAttack + homeDefenseConceded) / 2) * 0.94 + awayFormAdj;

    lambdaHome = Math.max(0.35, Math.min(3.4, rawHome));
    lambdaAway = Math.max(0.25, Math.min(3.1, rawAway));

    basis = `${homeStats.position}e (${homeStats.points} pts, ${homeAttack.toFixed(1)} b/m) vs ${awayStats.position}e (${awayStats.points} pts, ${awayAttack.toFixed(1)} b/m)`;
  } else if (homeStats && homeStats.playedGames > 0) {
    const homeAttack = homeStats.goalsFor / homeStats.playedGames;
    lambdaHome = Math.max(0.6, Math.min(2.9, homeAttack * 1.1));
    lambdaAway = 1.05;
    basis = `Classement partiel disponible (${homeStats.position}e à domicile)`;
  } else if (awayStats && awayStats.playedGames > 0) {
    const awayAttack = awayStats.goalsFor / awayStats.playedGames;
    lambdaHome = 1.35;
    lambdaAway = Math.max(0.5, Math.min(2.7, awayAttack * 0.95));
    basis = `Classement partiel disponible (${awayStats.position}e à l'extérieur)`;
  }

  let probHome = 0;
  let probDraw = 0;
  let probAway = 0;
  let over25 = 0;
  let btts = 0;
  let bestScore = { h: 1, a: 1, p: -1 };

  for (let h = 0; h <= 6; h++) {
    const pH = poissonProbability(lambdaHome, h);
    for (let a = 0; a <= 6; a++) {
      const pA = poissonProbability(lambdaAway, a);
      const joint = pH * pA;
      if (h > a) probHome += joint;
      else if (h === a) probDraw += joint;
      else probAway += joint;

      if (h + a >= 3) over25 += joint;
      if (h >= 1 && a >= 1) btts += joint;
      if (joint > bestScore.p) {
        bestScore = { h, a, p: joint };
      }
    }
  }

  const totalProb = probHome + probDraw + probAway || 1;
  const pctHome = Math.round((probHome / totalProb) * 100);
  const pctDraw = Math.round((probDraw / totalProb) * 100);
  const pctAway = Math.max(0, 100 - pctHome - pctDraw);
  const confidence = Math.max(pctHome, pctDraw, pctAway);

  let recommendedPick = 'Match nul (X)';
  if (pctHome >= pctAway && pctHome >= pctDraw) {
    recommendedPick =
      pctHome >= 52 ? `Victoire ${homeName}` : `${homeName} ou Nul (1X)`;
  } else if (pctAway > pctHome && pctAway >= pctDraw) {
    recommendedPick =
      pctAway >= 52 ? `Victoire ${awayName}` : `Nul ou ${awayName} (X2)`;
  }

  return {
    predictedHome: bestScore.h,
    predictedAway: bestScore.a,
    expectedGoalsHome: Number(lambdaHome.toFixed(2)),
    expectedGoalsAway: Number(lambdaAway.toFixed(2)),
    probHome: pctHome,
    probDraw: pctDraw,
    probAway: pctAway,
    over25: Math.round(over25 * 100),
    btts: Math.round(btts * 100),
    confidence,
    recommendedPick,
    basis,
    homeStats,
    awayStats,
  };
}

interface RawStandingsResponse {
  standings?: Array<{
    type?: string;
    table?: Array<{
      position: number;
      team: { id: number };
      playedGames: number;
      won: number;
      draw: number;
      lost: number;
      points: number;
      goalsFor: number;
      goalsAgainst: number;
      goalDifference: number;
      form?: string | null;
    }>;
  }>;
}

async function getStandingsMap(competitionCode: string): Promise<Map<number, TeamStandingStats>> {
  const map = new Map<number, TeamStandingStats>();
  if (!ALLOWED_COMPETITION_CODES.has(competitionCode)) {
    return map;
  }
  try {
    const data = await fetchFootballData<RawStandingsResponse>(
      `/competitions/${competitionCode}/standings`,
      30 * 60 * 1000,
    );
    const totalStanding =
      data.standings?.find((s) => s.type === 'TOTAL') || data.standings?.[0];
    if (totalStanding?.table) {
      for (const row of totalStanding.table) {
        map.set(row.team.id, {
          position: row.position,
          playedGames: row.playedGames,
          won: row.won,
          draw: row.draw,
          lost: row.lost,
          points: row.points,
          goalsFor: row.goalsFor,
          goalsAgainst: row.goalsAgainst,
          goalDifference: row.goalDifference,
          form: row.form ?? null,
        });
      }
    }
  } catch {
    // Some cup competitions do not have a standard TOTAL table; fallback safely.
  }
  return map;
}

interface RawMatchItem {
  id: number;
  utcDate: string;
  status: FootballMatch['status'];
  matchday: number | null;
  stage: string;
  venue?: string | null;
  competition: {
    id: number;
    name: string;
    code: string;
    emblem: string;
  };
  area?: {
    name: string;
    code: string;
  };
  homeTeam: {
    id: number;
    name: string;
    shortName?: string;
    tla?: string;
    crest?: string;
  };
  awayTeam: {
    id: number;
    name: string;
    shortName?: string;
    tla?: string;
    crest?: string;
  };
  score?: {
    winner: 'HOME_TEAM' | 'AWAY_TEAM' | 'DRAW' | null;
    fullTime?: { home: number | null; away: number | null };
    halfTime?: { home: number | null; away: number | null };
  };
}

function formatDateIso(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function isValidIsoDate(val: unknown): val is string {
  return typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val);
}

async function enrichMatches(rawMatches: RawMatchItem[]): Promise<FootballMatch[]> {
  const compCodes = Array.from(
    new Set(
      rawMatches
        .map((m) => m.competition?.code)
        .filter((c): c is string => Boolean(c && ALLOWED_COMPETITION_CODES.has(c))),
    ),
  ).slice(0, 5);

  const standingsByComp = new Map<string, Map<number, TeamStandingStats>>();
  await Promise.all(
    compCodes.map(async (code) => {
      const m = await getStandingsMap(code);
      standingsByComp.set(code, m);
    }),
  );

  return rawMatches
    .filter((m) => m.homeTeam?.name && m.awayTeam?.name)
    .map((m) => {
      const compCode = m.competition?.code || '';
      const standingsMap = standingsByComp.get(compCode) || new Map<number, TeamStandingStats>();
      const homeName = m.homeTeam.shortName || m.homeTeam.name;
      const awayName = m.awayTeam.shortName || m.awayTeam.name;

      return {
        id: m.id,
        utcDate: m.utcDate,
        status: m.status,
        matchday: m.matchday ?? null,
        stage: m.stage || 'REGULAR_SEASON',
        venue: m.venue ?? null,
        competition: {
          id: m.competition?.id ?? 0,
          name: m.competition?.name || 'Compétition',
          code: compCode,
          emblem: m.competition?.emblem || '',
        },
        area: {
          name: m.area?.name || '',
          code: m.area?.code || '',
        },
        homeTeam: {
          id: m.homeTeam.id,
          name: m.homeTeam.name,
          shortName: homeName,
          tla: m.homeTeam.tla || homeName.slice(0, 3).toUpperCase(),
          crest: m.homeTeam.crest || '',
        },
        awayTeam: {
          id: m.awayTeam.id,
          name: m.awayTeam.name,
          shortName: awayName,
          tla: m.awayTeam.tla || awayName.slice(0, 3).toUpperCase(),
          crest: m.awayTeam.crest || '',
        },
        score: {
          winner: m.score?.winner ?? null,
          fullTime: {
            home: m.score?.fullTime?.home ?? null,
            away: m.score?.fullTime?.away ?? null,
          },
          halfTime: {
            home: m.score?.halfTime?.home ?? null,
            away: m.score?.halfTime?.away ?? null,
          },
        },
        prediction: computeMatchPrediction(
          m.homeTeam.id,
          m.awayTeam.id,
          standingsMap,
          homeName,
          awayName,
        ),
      };
    });
}

async function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '256kb' }));

  // Restricted CORS for local Capacitor/WebView APK and configured APP_URL
  app.use('/api', (req, res, next) => {
    const origin = req.headers.origin;
    const allowedAppUrl = process.env.APP_URL?.trim();
    const isAllowedOrigin =
      !origin ||
      origin === 'http://localhost' ||
      origin === 'https://localhost' ||
      origin === 'capacitor://localhost' ||
      origin.startsWith('http://localhost:') ||
      (allowedAppUrl && origin === allowedAppUrl) ||
      origin.endsWith('.run.app');

    if (origin && isAllowedOrigin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    }

    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      apiKeyConfigured: Boolean(getApiKey()),
      provider: 'football-data.org',
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/football/competitions', async (_req, res) => {
    try {
      const data = await fetchFootballData<{ competitions?: CompetitionInfo[] }>(
        '/competitions',
        60 * 60 * 1000,
      );
      res.json({
        competitions: (data.competitions || []).filter((c) =>
          ALLOWED_COMPETITION_CODES.has(c.code),
        ),
      });
    } catch (error) {
      const status = (error as Error & { statusCode?: number }).statusCode || 500;
      res.status(status).json({
        error: error instanceof Error ? error.message : 'Erreur serveur',
        code:
          error instanceof Error && error.message === 'FOOTBALL_DATA_API_KEY_NOT_CONFIGURED'
            ? 'MISSING_API_KEY'
            : 'API_ERROR',
      });
    }
  });

  app.get('/api/football/matches', async (req, res) => {
    try {
      const competition =
        typeof req.query.competition === 'string'
          ? req.query.competition.trim().toUpperCase()
          : '';
      const teamQuery =
        typeof req.query.team === 'string' ? req.query.team.trim().toLowerCase() : '';
      const statusFilter =
        typeof req.query.status === 'string' ? req.query.status.trim().toUpperCase() : '';

      const now = new Date();
      const defaultFrom = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000);
      const defaultTo = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

      const dateFrom = isValidIsoDate(req.query.dateFrom)
        ? req.query.dateFrom
        : formatDateIso(defaultFrom);
      const dateTo = isValidIsoDate(req.query.dateTo)
        ? req.query.dateTo
        : formatDateIso(defaultTo);

      let endpoint = `/matches?dateFrom=${encodeURIComponent(dateFrom)}&dateTo=${encodeURIComponent(dateTo)}`;
      if (competition) {
        if (!ALLOWED_COMPETITION_CODES.has(competition)) {
          res.status(400).json({ error: 'Code championnat non supporté.' });
          return;
        }
        endpoint = `/competitions/${competition}/matches?dateFrom=${encodeURIComponent(dateFrom)}&dateTo=${encodeURIComponent(dateTo)}`;
      }

      const data = await fetchFootballData<{ matches?: RawMatchItem[] }>(
        endpoint,
        5 * 60 * 1000,
      );

      let matches = await enrichMatches(data.matches || []);

      if (statusFilter && statusFilter !== 'ALL') {
        if (statusFilter === 'UPCOMING') {
          matches = matches.filter((m) => m.status === 'SCHEDULED' || m.status === 'TIMED');
        } else if (statusFilter === 'LIVE') {
          matches = matches.filter((m) => m.status === 'IN_PLAY' || m.status === 'PAUSED');
        } else {
          matches = matches.filter((m) => m.status === statusFilter);
        }
      }

      if (teamQuery) {
        matches = matches.filter(
          (m) =>
            m.homeTeam.name.toLowerCase().includes(teamQuery) ||
            m.homeTeam.shortName.toLowerCase().includes(teamQuery) ||
            m.awayTeam.name.toLowerCase().includes(teamQuery) ||
            m.awayTeam.shortName.toLowerCase().includes(teamQuery) ||
            m.competition.name.toLowerCase().includes(teamQuery),
        );
      }

      matches.sort((a, b) => new Date(a.utcDate).getTime() - new Date(b.utcDate).getTime());

      res.json({
        count: matches.length,
        dateFrom,
        dateTo,
        matches: matches.slice(0, 80),
      });
    } catch (error) {
      const status = (error as Error & { statusCode?: number }).statusCode || 500;
      res.status(status).json({
        error: error instanceof Error ? error.message : 'Erreur serveur',
        code:
          error instanceof Error && error.message === 'FOOTBALL_DATA_API_KEY_NOT_CONFIGURED'
            ? 'MISSING_API_KEY'
            : 'API_ERROR',
      });
    }
  });

  app.get('/api/football/standings/:code', async (req, res) => {
    try {
      const code = req.params.code.trim().toUpperCase();
      if (!ALLOWED_COMPETITION_CODES.has(code)) {
        res.status(400).json({ error: 'Code championnat invalide.' });
        return;
      }
      const data = await fetchFootballData<unknown>(
        `/competitions/${code}/standings`,
        30 * 60 * 1000,
      );
      res.json(data);
    } catch (error) {
      const status = (error as Error & { statusCode?: number }).statusCode || 500;
      res.status(status).json({
        error: error instanceof Error ? error.message : 'Erreur serveur',
        code:
          error instanceof Error && error.message === 'FOOTBALL_DATA_API_KEY_NOT_CONFIGURED'
            ? 'MISSING_API_KEY'
            : 'API_ERROR',
      });
    }
  });

  app.get('/api/football/matches/:matchId', async (req, res) => {
    try {
      const matchId = req.params.matchId.trim();
      if (!/^\d{1,10}$/.test(matchId)) {
        res.status(400).json({ error: 'Identifiant de match invalide.' });
        return;
      }

      const rawMatch = await fetchFootballData<RawMatchItem>(
        `/matches/${matchId}`,
        5 * 60 * 1000,
      );
      const [enriched] = await enrichMatches([rawMatch]);

      let head2head: MatchDetailResponse['head2head'] = null;
      try {
        const h2hData = await fetchFootballData<{
          aggregates?: {
            numberOfMatches: number;
            totalGoals: number;
            homeTeam?: { wins: number; draws: number; losses: number };
            awayTeam?: { wins: number; draws: number; losses: number };
          };
          matches?: RawMatchItem[];
        }>(`/matches/${matchId}/head2head?limit=5`, 15 * 60 * 1000);

        if (h2hData.aggregates) {
          head2head = {
            numberOfMatches: h2hData.aggregates.numberOfMatches || 0,
            totalGoals: h2hData.aggregates.totalGoals || 0,
            homeTeam: h2hData.aggregates.homeTeam || { wins: 0, draws: 0, losses: 0 },
            awayTeam: h2hData.aggregates.awayTeam || { wins: 0, draws: 0, losses: 0 },
            recentMatches: (h2hData.matches || []).map((m) => ({
              id: m.id,
              utcDate: m.utcDate,
              competitionName: m.competition?.name || '',
              homeTeam: m.homeTeam?.shortName || m.homeTeam?.name || '',
              awayTeam: m.awayTeam?.shortName || m.awayTeam?.name || '',
              homeScore: m.score?.fullTime?.home ?? null,
              awayScore: m.score?.fullTime?.away ?? null,
            })),
          };
        }
      } catch {
        head2head = null;
      }

      res.json({
        match: enriched,
        head2head,
      } satisfies MatchDetailResponse);
    } catch (error) {
      const status = (error as Error & { statusCode?: number }).statusCode || 500;
      res.status(status).json({
        error: error instanceof Error ? error.message : 'Erreur serveur',
        code:
          error instanceof Error && error.message === 'FOOTBALL_DATA_API_KEY_NOT_CONFIGURED'
            ? 'MISSING_API_KEY'
            : 'API_ERROR',
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`FOOT AI PREDICT server running on http://0.0.0.0:${PORT}`);
  });
}

createApp();
