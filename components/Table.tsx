import React from 'react';
import { Player, GameState, PlayedCard as PlayedCardType, GamePhase } from '../types';
import { Card } from './Card';
import { motion, AnimatePresence } from 'framer-motion';
import { User, Cpu, Disc, Trophy } from 'lucide-react';

interface TableProps {
  gameState: GameState;
}

// Hexagonal positions for 6 players
// 1 (User): Bottom
// 2: Bottom Right
// 3: Top Right
// 4: Top
// 5: Top Left
// 6: Bottom Left
const SEAT_POSITIONS = [
  { id: 1, class: "bottom-4 left-1/2 -translate-x-1/2" }, // User
  { id: 2, class: "bottom-1/4 right-8" },
  { id: 3, class: "top-1/4 right-8" },
  { id: 4, class: "top-4 left-1/2 -translate-x-1/2" },
  { id: 5, class: "top-1/4 left-8" },
  { id: 6, class: "bottom-1/4 left-8" },
];

// Card play positions (closer to center)
const PLAY_POSITIONS = [
  { id: 1, x: 0, y: 80 },
  { id: 2, x: 100, y: 40 },
  { id: 3, x: 100, y: -40 },
  { id: 4, x: 0, y: -80 },
  { id: 5, x: -100, y: -40 },
  { id: 6, x: -100, y: 40 },
];

export const Table: React.FC<TableProps> = ({ gameState }) => {
  
  const getSeat = (id: number) => SEAT_POSITIONS.find(s => s.id === id);
  const bidder = gameState.players.find(p => p.id === gameState.highestBidder);

  return (
    <div className="relative w-full h-full bg-green-800 rounded-3xl shadow-inner border-8 border-amber-900 overflow-hidden">
      {/* Felt Texture */}
      <div className="absolute inset-0 opacity-30 bg-[url('https://www.transparenttextures.com/patterns/felt.png')] pointer-events-none"></div>

      {/* Center Logo / Trump Status / Shuffler Info */}
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
        <div className="w-48 h-48 rounded-full border-4 border-white/10 flex flex-col items-center justify-center text-white/20">
             {gameState.phase === GamePhase.SHUFFLER_DRAW ? (
                 <div className="text-center animate-pulse">
                     <p className="text-sm font-bold">Drawing Cards...</p>
                     <p className="text-xs">Lowest Wins Deal</p>
                 </div>
             ) : gameState.trumpSuit && (
                 <div className="text-center">
                     <p className="text-sm uppercase font-bold tracking-widest mb-2">Trump</p>
                     {gameState.isTrumpRevealed ? (
                         <span className={`text-6xl ${gameState.trumpSuit === '♥' || gameState.trumpSuit === '♦' ? 'text-red-500/80' : 'text-slate-900/80'}`}>
                             {gameState.trumpSuit}
                         </span>
                     ) : (
                        <span className="text-4xl">?</span>
                     )}
                 </div>
             )}
        </div>
      </div>

      {/* Trick Area / Draw Area */}
      <div className="absolute top-1/2 left-1/2 w-0 h-0">
        <AnimatePresence>
          {gameState.phase === GamePhase.SHUFFLER_DRAW 
            ? gameState.players.map(p => {
                const pos = PLAY_POSITIONS.find(play => play.id === p.id);
                if (!p.drawnCard) return null;
                return (
                    <motion.div
                        key={`draw-${p.id}`}
                        initial={{ opacity: 0, scale: 0 }}
                        animate={{ x: pos?.x || 0, y: pos?.y || 0, opacity: 1, scale: 1 }}
                        className="absolute -translate-x-1/2 -translate-y-1/2"
                    >
                        <Card card={p.drawnCard} />
                        <div className="text-center mt-1 bg-black/50 text-white text-xs px-1 rounded">{p.name}</div>
                    </motion.div>
                );
            })
            : gameState.currentTrick.map((play) => {
             const pos = PLAY_POSITIONS.find(p => p.id === play.playerId);
             return (
                 <motion.div
                    key={`played-${play.playerId}-${play.card.id}`}
                    initial={{ x: pos?.x ? pos.x * 2 : 0, y: pos?.y ? pos.y * 2 : 0, opacity: 0, scale: 0.5 }}
                    animate={{ x: pos?.x || 0, y: pos?.y || 0, opacity: 1, scale: 1, rotate: (Math.random() * 10 - 5) }}
                    exit={{ opacity: 0, scale: 0.5 }}
                    className="absolute -translate-x-1/2 -translate-y-1/2"
                 >
                     <Card card={play.card} />
                 </motion.div>
             );
          })}
        </AnimatePresence>
      </div>

      {/* Players */}
      {gameState.players.map(player => {
        if (player.id === 1 && gameState.phase !== GamePhase.SHUFFLER_DRAW) return null; // Handled separately in PlayerHand unless drawing
        
        const seat = getSeat(player.id);
        const isTurn = gameState.currentTurn === player.id && gameState.phase !== GamePhase.SHUFFLER_DRAW;
        const isWinner = gameState.highestBidder === player.id;
        const isDealer = gameState.dealerId === player.id;
        
        // Check if player is inactive (teammate of bidder in Hands Down mode)
        const isInactive = gameState.isHandsDown && 
                           bidder && 
                           player.team === bidder.team && 
                           player.id !== bidder.id;

        return (
          <div key={player.id} className={`absolute ${seat?.class} flex flex-col items-center transition-all duration-300 ${isInactive ? 'opacity-40 grayscale' : ''}`}>
            <div className={`
                relative flex flex-col items-center bg-stone-900/80 backdrop-blur-sm p-3 rounded-xl border-2
                ${isTurn ? 'border-yellow-400 scale-110 shadow-yellow-500/50 shadow-lg' : 'border-white/20'}
            `}>
               <div className="absolute -top-3 bg-stone-800 rounded-full p-1 border border-stone-600">
                  <Cpu size={16} className="text-stone-400" />
               </div>
               <span className="text-white font-bold text-sm mt-2">{player.name}</span>
               <span className="text-xs text-stone-400">Team {player.team}</span>
               {isWinner && <span className="text-xs text-yellow-400 font-bold">Bid Winner ({player.bid})</span>}
               
               {/* Mini Hand Representation */}
               {gameState.phase !== GamePhase.SHUFFLER_DRAW && (
                   <div className="flex -space-x-2 mt-2">
                     {player.hand.map((_, i) => (
                        <div key={i} className="w-4 h-6 bg-blue-800 rounded border border-white/30"></div>
                     ))}
                   </div>
               )}
               
               {gameState.phase === 'BIDDING' && player.bid && (
                   <div className="absolute -right-6 top-0 bg-white text-black font-bold rounded-full w-6 h-6 flex items-center justify-center text-xs">
                       {player.bid}
                   </div>
               )}
               {gameState.phase === 'BIDDING' && player.hasPassed && (
                   <div className="absolute -right-6 top-0 bg-stone-600 text-white font-bold rounded-full w-6 h-6 flex items-center justify-center text-xs">
                       P
                   </div>
               )}

               {/* Dealer Chip */}
               {isDealer && (
                   <div className="absolute -left-4 top-0 bg-amber-400 text-black font-serif font-bold rounded-full w-8 h-8 flex items-center justify-center text-xs border border-black shadow-lg z-10" title="Shuffler / Dealer">
                       D
                   </div>
               )}
            </div>
          </div>
        );
      })}
    </div>
  );
};