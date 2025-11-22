export enum Suit {
  HEARTS = '♥',
  DIAMONDS = '♦',
  CLUBS = '♣',
  SPADES = '♠'
}

export enum Rank {
  THREE = '3',
  FOUR = '4',
  FIVE = '5',
  SIX = '6',
  SEVEN = '7',
  EIGHT = '8',
  NINE = '9',
  TEN = '10',
  JACK = 'J',
  QUEEN = 'Q',
  KING = 'K',
  ACE = 'A'
}

export interface Card {
  id: string;
  suit: Suit;
  rank: Rank;
  value: number; // For comparison logic
}

export interface Player {
  id: number; // 1-6
  name: string;
  team: 'A' | 'B';
  hand: Card[];
  drawnCard?: Card; // Card drawn during shuffler selection
  isHuman: boolean;
  bid: number | null; // null if passed or hasn't bid
  hasPassed: boolean;
}

export enum GamePhase {
  SETUP = 'SETUP',
  SHUFFLER_DRAW = 'SHUFFLER_DRAW',
  DEALING = 'DEALING',
  BIDDING = 'BIDDING',
  TRUMP_SELECTION = 'TRUMP_SELECTION',
  PLAYING = 'PLAYING',
  ROUND_END = 'ROUND_END',
  GAME_OVER = 'GAME_OVER'
}

export interface PlayedCard {
  playerId: number;
  card: Card;
}

export interface GameState {
  gameEpoch: string; // Unique ID for the current game instance to invalidate stale effects
  phase: GamePhase;
  players: Player[];
  deck: Card[];
  currentTurn: number; // Player ID 1-6
  dealerId: number;
  teamAName: string;
  teamBName: string;
  
  // Scoring
  challengerScore: number; // Team B's accumulated score. Game resets dealer when this hits 0.

  // Bidding
  highestBid: number;
  highestBidder: number | null;
  biddingTurnCount: number; // Track single round of bidding
  
  // Hands Down Mode (Bid 8)
  isHandsDown: boolean;

  // Trump
  trumpSuit: Suit | null;
  isTrumpRevealed: boolean;
  
  // Trick
  currentTrick: PlayedCard[];
  leadSuit: Suit | null;
  
  // Scoring
  tricksTaken: {
    A: number;
    B: number;
  };
  
  gameLog: string[];
}