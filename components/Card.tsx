import React from 'react';
import { Card as CardType, Suit } from '../types';
import { SUIT_COLORS } from '../constants';
import { motion } from 'framer-motion';

interface CardProps {
  card: CardType;
  hidden?: boolean;
  onClick?: () => void;
  selected?: boolean;
  playable?: boolean;
  small?: boolean;
}

export const Card: React.FC<CardProps> = ({ card, hidden, onClick, selected, playable, small }) => {
  const colorClass = SUIT_COLORS[card.suit];
  
  if (hidden) {
    return (
      <motion.div 
        layout
        initial={{ scale: 0.8, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        className={`
          ${small ? 'w-10 h-14' : 'w-24 h-36'} 
          bg-gradient-to-br from-blue-800 to-blue-900 
          rounded-lg border-2 border-white shadow-md 
          flex items-center justify-center relative
        `}
      >
        <div className="w-full h-full opacity-20 bg-[url('https://www.transparenttextures.com/patterns/diagmonds-light.png')]"></div>
        <div className="absolute inset-0 flex items-center justify-center">
            <div className="w-8 h-8 rounded-full bg-blue-700 border border-blue-500"></div>
        </div>
      </motion.div>
    );
  }

  return (
    <motion.div 
      layout
      whileHover={playable ? { y: -10 } : {}}
      onClick={playable ? onClick : undefined}
      className={`
        ${small ? 'w-10 h-14 text-xs' : 'w-24 h-36 text-xl'} 
        bg-white rounded-lg shadow-xl select-none
        flex flex-col justify-between p-2
        transition-all duration-200
        ${selected ? 'ring-4 ring-yellow-400 -translate-y-4' : ''}
        ${playable ? 'cursor-pointer hover:shadow-2xl' : 'cursor-default opacity-100'}
        ${colorClass}
      `}
    >
      <div className="font-card-font font-bold leading-none text-left">
        <div>{card.rank}</div>
        <div>{card.suit}</div>
      </div>
      
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none opacity-20">
         <span className="text-5xl">{card.suit}</span>
      </div>

      <div className="font-card-font font-bold leading-none text-right rotate-180">
        <div>{card.rank}</div>
        <div>{card.suit}</div>
      </div>
    </motion.div>
  );
};