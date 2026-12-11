import type { CompetitionInfo, FootballMatch, MatchDetailResponse } from '../types/football.ts';

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');

export interface ApiHealthResponse {
  ok: boolean;
  apiKeyConfigured: boolean;
  provider: string;
  timestamp: string;
}

export class FootballApiError extends Error {
  code: string;
  status: number;

  constructor(message: string, code = 'API_ERROR', status = 500) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

async function apiFetch<T>(path: string): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    headers: { Accept: 'application/json' },
  });

  const data = (await response.json().catch(() => ({}))) as T & {
    error?: string;
    code?: string;
  };

  if (!response.ok) {
    throw new FootballApiError(
      data.error || `Erreur réseau (${response.status})`,
      data.code || 'API_ERROR',
      response.status,
    );
  }

  return data;
}

export async function fetchApiHealth(): Promise<ApiHealthResponse> {
  return apiFetch<ApiHealthResponse>('/api/health');
}

export async function fetchCompetitions(): Promise<CompetitionInfo[]> {
  const res = await apiFetch<{ competitions: CompetitionInfo[] }>('/api/football/competitions');
  return res.competitions || [];
}

export interface FetchMatchesParams {
  competition?: string;
  team?: string;
  status?: string;
  dateFrom?: string;
  dateTo?: string;
}

export async function fetchMatches(params: FetchMatchesParams = {}): Promise<{
  count: number;
  dateFrom: string;
  dateTo: string;
  matches: FootballMatch[];
}> {
  const qs = new URLSearchParams();
  if (params.competition) qs.set('competition', params.competition);
  if (params.team) qs.set('team', params.team);
  if (params.status) qs.set('status', params.status);
  if (params.dateFrom) qs.set('dateFrom', params.dateFrom);
  if (params.dateTo) qs.set('dateTo', params.dateTo);

  const queryStr = qs.toString();
  return apiFetch(`/api/football/matches${queryStr ? `?${queryStr}` : ''}`);
}

export async function fetchMatchDetail(matchId: number): Promise<MatchDetailResponse> {
  return apiFetch<MatchDetailResponse>(`/api/football/matches/${matchId}`);
}
