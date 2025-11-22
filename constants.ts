import { Rank, Suit } from "./types";

export const RANKS_ORDER = [
  Rank.THREE, Rank.FOUR, Rank.FIVE, Rank.SIX, Rank.SEVEN, 
  Rank.EIGHT, Rank.NINE, Rank.TEN, Rank.JACK, Rank.QUEEN, Rank.KING, Rank.ACE
];

export const SUIT_COLORS = {
  [Suit.HEARTS]: 'text-red-500',
  [Suit.DIAMONDS]: 'text-red-500',
  [Suit.CLUBS]: 'text-slate-900',
  [Suit.SPADES]: 'text-slate-900',
};

export const TEAM_SEATS = {
  A: [1, 3, 5],
  B: [2, 4, 6]
};

export const MIN_BID = 5;
export const MAX_BID = 8;