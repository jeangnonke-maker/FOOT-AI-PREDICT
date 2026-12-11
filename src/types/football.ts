export type MatchStatus =
  | 'SCHEDULED'
  | 'TIMED'
  | 'IN_PLAY'
  | 'PAUSED'
  | 'FINISHED'
  | 'POSTPONED'
  | 'SUSPENDED'
  | 'CANCELLED';

export interface TeamInfo {
  id: number;
  name: string;
  shortName: string;
  tla: string;
  crest: string;
}

export interface CompetitionInfo {
  id: number;
  name: string;
  code: string;
  type: string;
  emblem: string;
  area?: {
    id: number;
    name: string;
    code: string;
    flag?: string;
  };
  currentSeason?: {
    id: number;
    startDate: string;
    endDate: string;
    currentMatchday?: number;
  };
}

export interface TeamStandingStats {
  position: number;
  playedGames: number;
  won: number;
  draw: number;
  lost: number;
  points: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDifference: number;
  form?: string | null;
}

export interface MatchPredictionModel {
  predictedHome: number;
  predictedAway: number;
  expectedGoalsHome: number;
  expectedGoalsAway: number;
  probHome: number;
  probDraw: number;
  probAway: number;
  over25: number;
  btts: number;
  confidence: number;
  recommendedPick: string;
  basis: string;
  homeStats: TeamStandingStats | null;
  awayStats: TeamStandingStats | null;
}

export interface FootballMatch {
  id: number;
  utcDate: string;
  status: MatchStatus;
  matchday: number | null;
  stage: string;
  competition: {
    id: number;
    name: string;
    code: string;
    emblem: string;
  };
  area: {
    name: string;
    code: string;
  };
  homeTeam: TeamInfo;
  awayTeam: TeamInfo;
  score: {
    winner: 'HOME_TEAM' | 'AWAY_TEAM' | 'DRAW' | null;
    fullTime: {
      home: number | null;
      away: number | null;
    };
    halfTime: {
      home: number | null;
      away: number | null;
    };
  };
  venue?: string | null;
  prediction: MatchPredictionModel;
}

export interface MatchDetailResponse {
  match: FootballMatch;
  head2head: {
    numberOfMatches: number;
    totalGoals: number;
    homeTeam: {
      wins: number;
      draws: number;
      losses: number;
    };
    awayTeam: {
      wins: number;
      draws: number;
      losses: number;
    };
    recentMatches: Array<{
      id: number;
      utcDate: string;
      competitionName: string;
      homeTeam: string;
      awayTeam: string;
      homeScore: number | null;
      awayScore: number | null;
    }>;
  } | null;
}

export type SubscriptionPlan = 'none' | 'pass_7d' | 'pass_30d';

export interface UserProfile {
  uid: string;
  name: string;
  email: string;
  role: 'user' | 'admin';
  subscription: SubscriptionPlan;
  subscriptionExpiresAt: string | null;
  active: boolean;
  existsInFirestore?: boolean;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export type PredictionOutcomeStatus = 'pending' | 'exact' | 'correct_winner' | 'missed';

export interface SavedPrediction {
  id: string;
  matchId: number;
  competitionCode: string;
  competitionName: string;
  homeTeam: string;
  awayTeam: string;
  homeCrest: string;
  awayCrest: string;
  utcDate: string;
  predictedHome: number;
  predictedAway: number;
  probHome: number;
  probDraw: number;
  probAway: number;
  confidence: number;
  recommendedPick: string;
  actualHome: number | null;
  actualAway: number | null;
  matchStatus: string;
  outcomeStatus: PredictionOutcomeStatus;
  authorId: string;
  authorName: string;
  isOfficial: boolean;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface SubscriptionRequestDoc {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  planId: 'pass_7d' | 'pass_30d';
  planLabel: string;
  amountFcfa: number;
  phone: string;
  note: string;
  status: 'pending' | 'approved' | 'rejected';
  reviewedBy: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
}
