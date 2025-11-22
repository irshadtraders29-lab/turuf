import { Card, Rank, Suit, Player, GameState, PlayedCard } from "../types";
import { RANKS_ORDER } from "../constants";

// Helper to create a deck without 2s
export const createDeck = (): Card[] => {
  const deck: Card[] = [];
  let idCounter = 0;
  
  Object.values(Suit).forEach(suit => {
    RANKS_ORDER.forEach((rank, index) => {
      deck.push({
        id: `card-${idCounter++}`,
        suit,
        rank,
        value: index + 3 // 3 has value 3, A has value 14
      });
    });
  });
  
  return deck;
};

// Semi-natural shuffle: less random than perfect Math.random()
export const semiNaturalShuffle = (deck: Card[]): Card[] => {
  // Simulate a riffle shuffle with some clumps
  let shuffled = [...deck];
  for (let i = 0; i < 3; i++) { // 3 riffles
    const cutPoint = Math.floor(shuffled.length / 2) + (Math.floor(Math.random() * 5) - 2);
    const left = shuffled.slice(0, cutPoint);
    const right = shuffled.slice(cutPoint);
    const newDeck: Card[] = [];
    
    while (left.length > 0 || right.length > 0) {
      // Take a small clump (1-3 cards) from a random side
      const takeFromLeft = Math.random() > 0.5;
      const clumpSize = Math.floor(Math.random() * 3) + 1;
      
      if (takeFromLeft && left.length > 0) {
        newDeck.push(...left.splice(0, clumpSize));
      } else if (right.length > 0) {
        newDeck.push(...right.splice(0, clumpSize));
      } else if (left.length > 0) {
         newDeck.push(...left.splice(0, clumpSize));
      }
    }
    shuffled = newDeck;
  }
  return shuffled;
};

export const getCardPower = (card: Card, leadSuit: Suit | null, trumpSuit: Suit | null, isTrumpRevealed: boolean): number => {
  let score = card.value;
  
  if (isTrumpRevealed && trumpSuit && card.suit === trumpSuit) {
    score += 100; // Trump beats everything else
  } else if (leadSuit && card.suit === leadSuit) {
    score += 50; // Following suit beats off-suit (unless trump)
  }
  
  return score;
};

export const determineTrickWinner = (trick: PlayedCard[], trumpSuit: Suit | null, isTrumpRevealed: boolean): number => {
  if (trick.length === 0) return -1;

  const leadCard = trick[0].card;
  const leadSuit = leadCard.suit;
  
  let highestScore = -1;
  let winnerId = -1;

  trick.forEach(play => {
    const score = getCardPower(play.card, leadSuit, trumpSuit, isTrumpRevealed);
    if (score > highestScore) {
      highestScore = score;
      winnerId = play.playerId;
    }
  });

  return winnerId;
};

export const canPlayCard = (card: Card, hand: Card[], leadSuit: Suit | null, trumpSuit: Suit | null, isTrumpRevealed: boolean): boolean => {
  // If leading, any card is valid
  if (!leadSuit) return true;

  // Check if player has lead suit
  const hasLeadSuit = hand.some(c => c.suit === leadSuit);
  
  if (hasLeadSuit) {
    // Must follow suit
    return card.suit === leadSuit;
  }
  
  // Player does NOT have lead suit
  // If they play trump, it's valid ONLY if trump is revealed or they are revealing it now.
  // But revealing is a separate action.
  // In this simplified validator: 
  // If Trump is HIDDEN, they can play any non-trump card.
  // If they want to play a Trump card while hidden, they must have triggered the "Reveal" action first (handled in UI state).
  // So strictly speaking here: if trump is hidden, playing a trump card directly is illegal unless it's the only suit they have?
  // Rule: "Can be exposed only when player cannot follow suit". 
  // Implementation: If they play a trump card when void of lead suit, we assume they are revealing it if it's currently hidden.
  
  return true; // If void of lead suit, any discard/trump is technically allowed card-wise. Logic handles the reveal side effect.
};

// Simple AI Bot
export const getBotMove = (
  player: Player, 
  gameState: GameState
): { action: 'PLAY' | 'REVEAL_TRUMP', card?: Card } => {
  
  const { leadSuit, trumpSuit, isTrumpRevealed, currentTrick } = gameState;
  
  // 1. If leading
  if (!leadSuit) {
    // Play highest card of longest suit (basic strategy)
    // Simplified: Play random high card
    const sortedHand = [...player.hand].sort((a, b) => b.value - a.value);
    return { action: 'PLAY', card: sortedHand[0] };
  }

  // 2. If following
  const playableCards = player.hand.filter(c => c.suit === leadSuit);
  
  if (playableCards.length > 0) {
    // Must follow suit. Try to win if possible, else dump low.
    // Find current winner rank to beat
    const winningCardValue = 0; // Simplified for bot
    // Just play highest for now
    playableCards.sort((a, b) => b.value - a.value);
    return { action: 'PLAY', card: playableCards[0] };
  }

  // 3. Void of lead suit
  // Check if we have trump
  const trumps = trumpSuit ? player.hand.filter(c => c.suit === trumpSuit) : [];
  
  if (trumps.length > 0) {
    // If trump is hidden, bot decides to reveal if they have a strong trump or many trumps
    if (!isTrumpRevealed) {
        // Reveal if we have a high trump (K or A) or more than 2 trumps
        const hasHighTrump = trumps.some(c => c.value >= 13); // K or A
        if (hasHighTrump || trumps.length > 1) {
             return { action: 'REVEAL_TRUMP' };
        }
    } else {
        // Trump already revealed, play low trump to win or high to secure
        trumps.sort((a, b) => a.value - b.value); // Play lowest trump that wins? Just play lowest trump for efficiency
        return { action: 'PLAY', card: trumps[0] };
    }
  }

  // 4. Dump lowest non-trump
  const safeDiscards = player.hand.filter(c => c.suit !== trumpSuit);
  if (safeDiscards.length > 0) {
      safeDiscards.sort((a, b) => a.value - b.value); // Lowest first
      return { action: 'PLAY', card: safeDiscards[0] };
  }

  // Only trumps left (and trump hidden logic passed?)
  return { action: 'PLAY', card: player.hand[0] };
};