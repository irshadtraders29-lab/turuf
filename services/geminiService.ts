import { GoogleGenAI } from "@google/genai";
import { GameState } from "../types";

// Helper to format game state for the LLM
const formatGameStateForPrompt = (state: GameState): string => {
  const player = state.players.find(p => p.id === 1);
  const hand = player?.hand.map(c => `${c.rank}${c.suit}`).join(', ') || 'Empty';
  
  return `
    Game Phase: ${state.phase}
    Current Turn: Player ${state.currentTurn} (${state.players[state.currentTurn - 1].name})
    Trump: ${state.isTrumpRevealed ? state.trumpSuit : 'Hidden'}
    Scores - Team A: ${state.tricksTaken.A}, Team B: ${state.tricksTaken.B}
    Bid: ${state.highestBid} by Player ${state.highestBidder}
    Your Hand (Player 1): ${hand}
    Current Trick: ${state.currentTrick.map(p => `P${p.playerId}:${p.card.rank}${p.card.suit}`).join(', ')}
  `;
};

export const getGameCommentary = async (gameState: GameState): Promise<string> => {
  const apiKey = process.env.API_KEY;
  if (!apiKey) {
    return "Gemini API Key not found. Commentary unavailable.";
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    
    // We use Flash for speed as this is a real-time-ish game commentary
    const modelId = 'gemini-2.5-flash'; 
    
    const prompt = `
      You are a witty and strategic commentator for a card game called "Six Player Color Bid".
      Analyze the current game state and give a 1-sentence snappy comment. 
      If it's the user's turn (Player 1), give a subtle hint.
      
      Game State:
      ${formatGameStateForPrompt(gameState)}
    `;

    const response = await ai.models.generateContent({
      model: modelId,
      contents: prompt,
      config: {
          maxOutputTokens: 100,
          temperature: 0.7
      }
    });

    return response.text || "Interesting move...";
  } catch (error) {
    console.error("Gemini API Error:", error);
    return "The commentator is speechless (API Error).";
  }
};