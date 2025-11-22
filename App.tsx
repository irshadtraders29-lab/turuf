import React, { useState, useEffect, useRef } from 'react';
import { 
    Card as CardType, GameState, GamePhase, Player, Suit, Rank, PlayedCard 
} from './types';
import { TEAM_SEATS, MIN_BID, MAX_BID } from './constants';
import { createDeck, semiNaturalShuffle, getBotMove, canPlayCard, determineTrickWinner } from './services/gameUtils';
import { Table } from './components/Table';
import { Card } from './components/Card';
import { getGameCommentary } from './services/geminiService';
import { Play, MessageSquare, Eye, Trophy, Info, AlertTriangle, Shuffle } from 'lucide-react';

// Initial State Factory
const createInitialState = (): GameState => ({
    gameEpoch: Date.now().toString(),
    phase: GamePhase.SETUP,
    players: Array.from({ length: 6 }, (_, i) => ({
        id: i + 1,
        name: i === 0 ? "You" : `Bot ${i + 1}`,
        team: TEAM_SEATS.A.includes(i + 1) ? 'A' : 'B',
        hand: [],
        isHuman: i === 0,
        bid: null,
        hasPassed: false
    })),
    deck: [],
    currentTurn: 1,
    dealerId: 0, // 0 indicates no dealer selected yet
    teamAName: "Team A",
    teamBName: "Team B",
    challengerScore: 0,
    highestBid: 0,
    highestBidder: null,
    biddingTurnCount: 0,
    isHandsDown: false,
    trumpSuit: null,
    isTrumpRevealed: false,
    currentTrick: [],
    leadSuit: null,
    tricksTaken: { A: 0, B: 0 },
    gameLog: ["Welcome to Six Player Color Bid!", "Click Start Match to draw for the Shuffler."]
});

const App: React.FC = () => {
    const [gameState, setGameState] = useState<GameState>(createInitialState());
    const [commentary, setCommentary] = useState<string>("Welcome! Let's see who deals first.");
    
    // Use Ref for bot processing to avoid re-renders cancelling the timeout
    const isBotScheduled = useRef(false);
    const lastTurnRef = useRef<number>(0); // Track turn changes to reset locks
    const scrollRef = useRef<HTMLDivElement>(null);

    // Auto-scroll logs
    useEffect(() => {
        if (scrollRef.current) {
            scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
        }
    }, [gameState.gameLog]);

    // Helper to sort hand: Spades > Hearts > Clubs > Diamonds, then by Rank (A to 3)
    const sortHand = (hand: CardType[]): CardType[] => {
        const suitOrder: Record<string, number> = {
            [Suit.SPADES]: 0,
            [Suit.HEARTS]: 1,
            [Suit.CLUBS]: 2,
            [Suit.DIAMONDS]: 3
        };
        
        return [...hand].sort((a, b) => {
            if (a.suit !== b.suit) {
                return (suitOrder[a.suit] ?? 0) - (suitOrder[b.suit] ?? 0);
            }
            // Sort value Descending (A=14 down to 3=3)
            return b.value - a.value;
        });
    };

    // Helper to calculate next active player, skipping teammates if Hands Down is active
    const getNextActivePlayer = (currentId: number, players: Player[], bidderId: number | null, isHandsDown: boolean): number => {
        let next = (currentId % 6) + 1;
        
        if (!isHandsDown || !bidderId) return next;

        const bidder = players.find(p => p.id === bidderId);
        if (!bidder) return next;

        // Loop to find next valid player (Bidder OR Opponent Team)
        for (let i = 0; i < 6; i++) {
            const nextPlayer = players.find(p => p.id === next);
            if (nextPlayer) {
                const isTeammate = nextPlayer.team === bidder.team && nextPlayer.id !== bidder.id;
                if (!isTeammate) return next; // Found valid player
            }
            next = (next % 6) + 1;
        }
        return next;
    };

    // --- Actions ---

    // PHASE 1: Draw for Shuffler
    const startShufflerSelection = () => {
        isBotScheduled.current = false;
        const deck = semiNaturalShuffle(createDeck());
        
        // Deal 1 card to each player
        const drawPlayers = gameState.players.map((p, i) => ({
            ...p,
            hand: [],
            drawnCard: deck[i],
            bid: null,
            hasPassed: false
        }));

        setGameState(prev => ({
            ...prev,
            gameEpoch: Date.now().toString(),
            phase: GamePhase.SHUFFLER_DRAW,
            players: drawPlayers,
            deck: deck.slice(6), // Remaining deck
            gameLog: ["--- DETERMINING SHUFFLER ---", "Dealing one card to each player...", "Lowest card will be the Shuffler (Team A)."],
            challengerScore: 0, // Reset score for new session
            dealerId: 0,
            tricksTaken: { A: 0, B: 0 }
        }));

        // Delay to show cards, then calculate winner and start round
        setTimeout(() => {
            setGameState(prev => {
                // Find lowest card (Value asc, then Suit order if needed)
                // Value 3 is lowest. A is 14.
                let lowestVal = 100;
                let newDealerId = 1;

                prev.players.forEach(p => {
                    if (p.drawnCard && p.drawnCard.value < lowestVal) {
                        lowestVal = p.drawnCard.value;
                        newDealerId = p.id;
                    } else if (p.drawnCard && p.drawnCard.value === lowestVal) {
                        // Tie break
                    }
                });
                
                // Assign Teams based on Dealer
                const isOdd = newDealerId % 2 !== 0;
                const teamAIds = isOdd ? [1, 3, 5] : [2, 4, 6];

                const playersWithTeams = prev.players.map(p => ({
                    ...p,
                    team: teamAIds.includes(p.id) ? 'A' as const : 'B' as const,
                    drawnCard: undefined // Clear drawn card
                }));

                return {
                    ...prev,
                    dealerId: newDealerId,
                    players: playersWithTeams,
                    gameLog: [...prev.gameLog, `Player ${newDealerId} has the lowest card!`, `Player ${newDealerId} is the Shuffler (Team A).`]
                };
            });

            // Start the actual round after a brief pause
            setTimeout(() => startRound(), 2000);
        }, 3000);
    };

    // Rotates the shuffler based on the specific session rule
    const rotateShuffler = (winningTeam: 'A' | 'B') => {
        setGameState(prev => {
            // Logic: IF lowest_card_team (Team A) == winning_team THEN next_shuffler = next_player_in_same_team
            // Since Session only ends when Team B hits 0, Team A (Shuffler's team) is ALWAYS the winner of the session.
            // So 'sameTeamWins' is essentially always true here.
            
            const shufflerTeam = 'A'; 
            const sameTeamWins = winningTeam === shufflerTeam;
            
            let newDealerId;

            if (sameTeamWins) {
                // Next player in same team (+2 steps in a 6 player circle)
                newDealerId = prev.dealerId + 2;
                if (newDealerId > 6) newDealerId -= 6;
            } else {
                // Next player of opposite team (+1 step) - (Unreachable under current rules but kept for safety)
                newDealerId = prev.dealerId + 1;
                if (newDealerId > 6) newDealerId -= 6;
            }

            // Update Teams based on new Dealer
            // If new Dealer is Odd (1,3,5), Team A is {1,3,5}
            // If new Dealer is Even (2,4,6), Team A is {2,4,6}
            const isOdd = newDealerId % 2 !== 0;
            const teamAIds = isOdd ? [1, 3, 5] : [2, 4, 6];

            const newPlayers = prev.players.map(p => ({
                ...p,
                team: teamAIds.includes(p.id) ? 'A' as const : 'B' as const,
                hand: [],
                bid: null,
                hasPassed: false,
                drawnCard: undefined
            }));

            return {
                ...prev,
                dealerId: newDealerId,
                players: newPlayers,
                challengerScore: 0, // Reset Session Score
                gameEpoch: Date.now().toString(),
                gameLog: [
                    ...prev.gameLog, 
                    `--- SESSION ENDED ---`,
                    `Team B Points dropped to 0. Team A Wins Session!`,
                    `New Shuffler rotates to Player ${newDealerId} (Next Teammate).`,
                    `Starting New Session...`
                ]
            };
        });

        // Give time to read the message then start
        setTimeout(() => startRound(), 4000);
    };

    // PHASE 2: Start a Round (Deal Cards)
    const startRound = () => {
        setGameState(prev => {
            // Verify we have a dealer (if coming from debug/restart)
            if (prev.dealerId === 0) return prev;

            // Deck & Shuffle
            const deck = semiNaturalShuffle(createDeck());
            
            // Cut Logic: Player to Right of Dealer (ID - 1 or 6 if 1)
            const cutterId = prev.dealerId === 1 ? 6 : prev.dealerId - 1;

            // Deal
            const players = prev.players.map(p => ({
                ...p,
                hand: sortHand(deck.slice((p.id - 1) * 8, p.id * 8)),
                bid: null,
                hasPassed: false
            }));

            // Rule: "The shuffler is the one who always gives the first bid"
            const firstBidder = prev.dealerId;

            return {
                ...prev,
                phase: GamePhase.BIDDING,
                players,
                deck: [], 
                currentTurn: firstBidder, 
                highestBid: 0,
                highestBidder: null,
                biddingTurnCount: 0, 
                isHandsDown: false,
                tricksTaken: { A: 0, B: 0 },
                gameLog: [
                    ...prev.gameLog, 
                    "--- NEW ROUND ---", 
                    `Player ${cutterId} cuts the deck.`, 
                    `Player ${prev.dealerId} (Shuffler) starts bidding.`,
                    `Team B Score: ${prev.challengerScore}`
                ],
                trumpSuit: null,
                isTrumpRevealed: false,
                currentTrick: [],
                leadSuit: null
            };
        });
    };

    const handleBid = (bid: number | null) => {
        processBid(1, bid);
    };

    const processBid = (playerId: number, bid: number | null) => {
        setGameState(prev => {
            if (prev.phase !== GamePhase.BIDDING) return prev;
            if (prev.currentTurn !== playerId) return prev;

            // Update the player who made the action
            const newPlayers = prev.players.map(p => {
                if (p.id === playerId) {
                    return { 
                        ...p, 
                        bid: bid !== null ? bid : p.bid, 
                        hasPassed: bid === null
                    };
                }
                return p;
            });

            const player = newPlayers.find(p => p.id === playerId)!;
            let logMsg = bid ? `${player.name} bids ${bid}.` : `${player.name} passed.`;
            
            let newHighestBid = prev.highestBid;
            let newHighestBidder = prev.highestBidder;
            let newIsHandsDown = prev.isHandsDown;

            if (bid && bid > prev.highestBid) {
                newHighestBid = bid;
                newHighestBidder = playerId;
                if (bid === MAX_BID) {
                    newIsHandsDown = true;
                    logMsg += " HANDS DOWN! (Team will sit out)";
                }
            }

            // Increase turn count
            const newTurnCount = prev.biddingTurnCount + 1;
            
            // Single Round Logic: Ends after 6 turns
            const maxBidReached = newHighestBid === MAX_BID;
            const biddingFinished = newTurnCount >= 6 || maxBidReached;

            let newPhase: GamePhase = prev.phase;
            let nextTurn = prev.currentTurn;

            if (biddingFinished) {
                newPhase = GamePhase.TRUMP_SELECTION;
                
                if (newHighestBidder === null) {
                     logMsg += " Everyone passed. Dealer forced to bid 5.";
                     newHighestBidder = prev.dealerId;
                     newHighestBid = 5;
                } else {
                     logMsg += ` Bidding ended. ${newPlayers.find(p => p.id === newHighestBidder)?.name} wins with ${newHighestBid}.`;
                }
                
                nextTurn = newHighestBidder!; 
            } else {
                nextTurn = (prev.currentTurn % 6) + 1;
            }

            return {
                ...prev,
                players: newPlayers,
                highestBid: newHighestBid,
                highestBidder: newHighestBidder,
                biddingTurnCount: newTurnCount,
                isHandsDown: newIsHandsDown,
                currentTurn: nextTurn,
                phase: newPhase,
                gameLog: [...prev.gameLog, logMsg]
            };
        });
    };

    const selectTrump = (suit: Suit) => {
        setGameState(prev => {
            // Rule: "who so ever bids player right to him starts the game"
            const winnerId = prev.highestBidder!;
            let startPlayerId = (winnerId % 6) + 1;
            const startPlayerName = prev.players.find(p => p.id === startPlayerId)?.name;

            return {
                ...prev,
                trumpSuit: suit,
                phase: GamePhase.PLAYING,
                currentTurn: startPlayerId, 
                gameLog: [...prev.gameLog, `${prev.players.find(p => p.id === prev.highestBidder)?.name} selected a secret trump.`, `${startPlayerName} leads the first trick!`]
            };
        });
    };

    const playCard = (playerId: number, card: CardType) => {
        setGameState(prev => {
            if (prev.currentTurn !== playerId) return prev;

            const newPlayers = prev.players.map(p => {
                if (p.id === playerId) {
                    return {
                        ...p,
                        hand: p.hand.filter(c => c.id !== card.id)
                    };
                }
                return p;
            });
            
            const player = newPlayers.find(p => p.id === playerId)!;
            const newTrick: PlayedCard[] = [...prev.currentTrick, { playerId, card }];
            
            let leadSuit = prev.leadSuit;
            if (newTrick.length === 1) {
                leadSuit = card.suit;
            }

            const nextTurn = getNextActivePlayer(prev.currentTurn, newPlayers, prev.highestBidder, prev.isHandsDown);
            
            return {
                ...prev,
                players: newPlayers,
                currentTrick: newTrick,
                leadSuit,
                currentTurn: nextTurn,
                gameLog: [...prev.gameLog, `${player.name} plays ${card.rank}${card.suit}`]
            };
        });
    };

    const revealTrump = () => {
        setGameState(prev => ({
            ...prev,
            isTrumpRevealed: true,
            gameLog: [...prev.gameLog, `TRUMP REVEALED! It is ${prev.trumpSuit}!`]
        }));
    };

    const resolveTrick = () => {
        setGameState(prev => {
            const winnerId = determineTrickWinner(prev.currentTrick, prev.trumpSuit, prev.isTrumpRevealed);
            
            if (winnerId === -1) {
                return {
                    ...prev,
                    currentTrick: [],
                    leadSuit: null,
                    gameLog: [...prev.gameLog, "Error resolving trick."]
                };
            }

            const winner = prev.players.find(p => p.id === winnerId);
            if (!winner) return prev;

            const newTricksTaken = { ...prev.tricksTaken };
            newTricksTaken[winner.team] += 1;

            const totalTricks = newTricksTaken.A + newTricksTaken.B;
            let phase = prev.phase;
            let log = [`${winner.name} wins the trick!`];
            let nextLeader = winnerId;
            let newChallengerScore = prev.challengerScore;
            
            // Round End Check
            if (totalTricks === 8) {
                phase = GamePhase.ROUND_END;
                
                const bidTeam = prev.players.find(p => p.id === prev.highestBidder)?.team;
                const bidValue = prev.highestBid;
                const tricks = newTricksTaken[bidTeam!];
                const success = tricks >= bidValue;
                
                const multiplier = prev.isHandsDown ? 2 : 1;
                const points = bidValue * multiplier;

                const roundWinnerTeam = success ? bidTeam : (bidTeam === 'A' ? 'B' : 'A');

                if (roundWinnerTeam === 'B') {
                    // Team B (Challengers) Won
                    newChallengerScore += points;
                    log.push(`Team B (Challengers) Wins! +${points} Points. Total: ${newChallengerScore}`);
                } else {
                    // Team A (Shuffler) Won
                    newChallengerScore -= points;
                    if (newChallengerScore < 0) newChallengerScore = 0; // Floor at 0
                    log.push(`Team A (Shuffler) Wins! -${points} Points from Challengers. Total: ${newChallengerScore}`);
                }
                
                if (newChallengerScore <= 0) {
                    log.push("Team B Score dropped to Zero! Shuffler's reign ends.");
                } else {
                    log.push("Team B still has points. Same Shuffler deals next round.");
                }
            }

            return {
                ...prev,
                phase,
                challengerScore: newChallengerScore,
                currentTrick: [],
                leadSuit: null,
                currentTurn: nextLeader, 
                tricksTaken: newTricksTaken,
                gameLog: [...prev.gameLog, ...log]
            };
        });
    };

    // --- Phase Management Effect ---
    useEffect(() => {
        if (gameState.phase === GamePhase.ROUND_END) {
            const timer = setTimeout(() => {
                // Check session score to determine next phase
                if (gameState.challengerScore <= 0) {
                    rotateShuffler('A'); // Team A (Shuffler) wins session
                } else {
                    startRound(); // Continue session with same shuffler
                }
            }, 4000);
            return () => clearTimeout(timer);
        }
    }, [gameState.phase, gameState.challengerScore]);


    // --- Bot Loop ---
    useEffect(() => {
        let timer: ReturnType<typeof setTimeout>;
        
        const currentPlayer = gameState.players.find(p => p.id === gameState.currentTurn);
        const isBot = currentPlayer && !currentPlayer.isHuman;

        // Reset locks on turn change
        if (gameState.currentTurn !== lastTurnRef.current) {
            isBotScheduled.current = false;
            lastTurnRef.current = gameState.currentTurn;
        }
        
        // Safe reset for non-bot phases
        if (!isBot || [GamePhase.SETUP, GamePhase.SHUFFLER_DRAW, GamePhase.ROUND_END, GamePhase.GAME_OVER].includes(gameState.phase)) {
            isBotScheduled.current = false;
        }

        if (isBot && !isBotScheduled.current) {
            
            if (gameState.phase === GamePhase.BIDDING) {
                isBotScheduled.current = true;
                timer = setTimeout(() => {
                    try {
                        const highCards = currentPlayer.hand.filter(c => c.value >= 11).length;
                        const currentHigh = gameState.highestBid;
                        let bid = null;
                        const minBid = currentHigh < 5 ? 5 : currentHigh + 1;
                        
                        if (minBid <= MAX_BID) {
                             if (highCards >= 3 && minBid <= 6) bid = minBid;
                             else if (highCards >= 5 && minBid <= 7) bid = minBid;
                             else if (highCards >= 6 && minBid <= 8) bid = minBid;
                        }
                        processBid(currentPlayer.id, bid);
                    } finally {
                        isBotScheduled.current = false;
                    }
                }, 1000);
            }
            
            else if (gameState.phase === GamePhase.TRUMP_SELECTION) {
                isBotScheduled.current = true;
                timer = setTimeout(() => {
                    try {
                        const suitsCount: Record<string, number> = {};
                        currentPlayer.hand.forEach(c => {
                            suitsCount[c.suit] = (suitsCount[c.suit] || 0) + 1;
                        });
                        const bestSuit = Object.entries(suitsCount).sort((a,b) => b[1] - a[1])[0][0] as Suit;
                        selectTrump(bestSuit);
                    } finally {
                        isBotScheduled.current = false;
                    }
                }, 1500);
            }

            else if (gameState.phase === GamePhase.PLAYING) {
                const trickSize = gameState.isHandsDown ? 4 : 6;
                if (gameState.currentTrick.length === trickSize) return;

                isBotScheduled.current = true;
                timer = setTimeout(() => {
                    try {
                        const move = getBotMove(currentPlayer, gameState);
                        if (move.action === 'REVEAL_TRUMP') {
                             setGameState(prev => ({
                                 ...prev,
                                 isTrumpRevealed: true,
                                 gameLog: [...prev.gameLog, `${currentPlayer.name} REVEALS TRUMP: ${prev.trumpSuit}!`]
                             }));
                             return;
                        }
                        if (move.card) playCard(currentPlayer.id, move.card);
                    } catch(e) {
                        console.error("Bot Error:", e);
                    } finally {
                        isBotScheduled.current = false;
                    }
                }, 1000);
            }
        }

        // Auto-Resolve Trick
        const trickSize = gameState.isHandsDown ? 4 : 6;
        if (gameState.phase === GamePhase.PLAYING && gameState.currentTrick.length === trickSize && !isBotScheduled.current) {
             isBotScheduled.current = true;
             timer = setTimeout(() => {
                 try { resolveTrick(); } 
                 catch (e) { console.error(e); } 
                 finally { isBotScheduled.current = false; }
             }, 2000);
        }

        return () => clearTimeout(timer);
    }, [gameState]);

    const requestCommentary = async () => {
        const comment = await getGameCommentary(gameState);
        setCommentary(comment);
    };

    // --- UI Renders ---

    const renderSetup = () => (
        <div className="flex flex-col items-center justify-center h-full space-y-6 animate-in fade-in zoom-in duration-500">
            <h1 className="text-6xl font-bold text-yellow-500 mb-8 font-serif">Six Player Color Bid</h1>
            <div className="bg-stone-800 p-8 rounded-2xl shadow-2xl border border-stone-600 w-96 text-center">
                <h2 className="text-2xl mb-4 font-bold text-white">Start Game</h2>
                <p className="text-stone-400 mb-6 text-sm">Click below to draw cards. The player with the lowest card becomes the Shuffler (Team A).</p>
                <button 
                    onClick={startShufflerSelection}
                    className="w-full bg-yellow-600 hover:bg-yellow-500 text-black font-bold py-3 rounded transition-colors flex items-center justify-center gap-2"
                >
                    <Shuffle size={20} /> Draw for Shuffler
                </button>
            </div>
        </div>
    );

    const renderBiddingControls = () => {
        const myTurn = gameState.currentTurn === 1 && gameState.phase === GamePhase.BIDDING;
        const currentBid = gameState.highestBid;
        if (!myTurn) return null;

        return (
            <div className="absolute bottom-32 left-1/2 -translate-x-1/2 bg-stone-900/90 backdrop-blur p-4 rounded-xl border border-yellow-500/50 flex gap-2 animate-in slide-in-from-bottom-10 z-40">
                <span className="text-white font-bold mr-4 flex items-center">Your Turn:</span>
                {[5, 6, 7, 8].map(amount => (
                    <button
                        key={amount}
                        disabled={amount <= currentBid}
                        onClick={() => handleBid(amount)}
                        className={`
                            w-10 h-10 rounded-full font-bold transition-all 
                            ${amount <= currentBid 
                                ? 'bg-stone-700 text-stone-500 cursor-not-allowed' 
                                : amount === 8 
                                    ? 'bg-red-600 text-white hover:bg-red-500 scale-110 ring-2 ring-red-400' 
                                    : 'bg-yellow-500 text-black hover:bg-yellow-400 hover:scale-110'}
                        `}
                    >
                        {amount}
                    </button>
                ))}
                <button onClick={() => handleBid(null)} className="px-4 bg-stone-600 hover:bg-stone-500 text-white rounded-full font-bold ml-2">
                    Pass
                </button>
            </div>
        );
    };

    const renderTrumpSelection = () => {
        if (gameState.phase !== GamePhase.TRUMP_SELECTION || gameState.currentTurn !== 1) return null;
        return (
             <div className="absolute inset-0 bg-black/80 z-50 flex items-center justify-center animate-in fade-in">
                 <div className="bg-stone-800 p-8 rounded-2xl border-2 border-yellow-500 text-center shadow-2xl max-w-xl">
                     <h2 className="text-3xl font-bold text-white mb-2">You Won the Bid!</h2>
                     <p className="text-stone-300 mb-6">Select a Secret Trump Suit</p>
                     <div className="flex gap-4 justify-center">
                         {Object.values(Suit).map(suit => (
                             <button 
                                key={suit} onClick={() => selectTrump(suit)}
                                className="w-20 h-20 text-5xl bg-white rounded-xl hover:scale-110 transition-transform shadow-lg flex items-center justify-center"
                             >
                                 <span className={suit === Suit.HEARTS || suit === Suit.DIAMONDS ? 'text-red-500' : 'text-black'}>{suit}</span>
                             </button>
                         ))}
                     </div>
                 </div>
             </div>
        );
    };

    const myPlayer = gameState.players[0];
    const myTurn = gameState.currentTurn === 1 && gameState.phase === GamePhase.PLAYING;
    
    const canReveal = myTurn && !gameState.isTrumpRevealed && gameState.trumpSuit && 
                      gameState.leadSuit && !myPlayer.hand.some(c => c.suit === gameState.leadSuit) &&
                      myPlayer.hand.some(c => c.suit === gameState.trumpSuit);

    return (
        <div className="w-screen h-screen flex bg-stone-950 overflow-hidden">
            {/* Sidebar */}
            <div className="w-80 bg-stone-900 border-r border-stone-800 flex flex-col">
                <div className="p-4 border-b border-stone-800">
                    <h2 className="font-serif text-xl text-yellow-500 font-bold flex items-center gap-2">
                         <Trophy size={20} /> Session Score
                    </h2>
                    <div className="mt-4 p-4 bg-stone-800 rounded-lg border border-stone-700 text-center">
                        <div className="text-sm text-stone-400 mb-1">Team B (Challengers) Points</div>
                        <div className="text-4xl font-bold text-white">{gameState.challengerScore}</div>
                        <div className="text-xs text-stone-500 mt-2">Goal: Reach 0 to change Shuffler</div>
                    </div>
                    
                    <div className="mt-4 space-y-2">
                        <h3 className="text-xs uppercase text-stone-500 font-bold">Current Round Tricks</h3>
                        <div className="flex justify-between p-2 bg-stone-950 rounded border border-stone-800">
                            <span className="text-blue-300">Team A</span>
                            <span className="font-bold text-white">{gameState.tricksTaken.A}</span>
                        </div>
                        <div className="flex justify-between p-2 bg-stone-950 rounded border border-stone-800">
                            <span className="text-red-300">Team B</span>
                            <span className="font-bold text-white">{gameState.tricksTaken.B}</span>
                        </div>
                    </div>
                </div>
                
                <div className="p-4 flex-1 flex flex-col border-b border-stone-800 bg-stone-900/50">
                    <div className="flex items-center justify-between mb-2">
                        <h3 className="text-stone-400 text-sm font-bold flex items-center gap-2">
                            <MessageSquare size={14} /> Commentary
                        </h3>
                        <button onClick={requestCommentary} className="text-xs bg-stone-700 hover:bg-stone-600 px-2 py-1 rounded text-white">AI</button>
                    </div>
                    <div className="bg-stone-800/50 p-3 rounded-lg border border-stone-700 italic text-stone-300 text-sm min-h-[60px] flex items-center">
                        "{commentary}"
                    </div>
                </div>

                <div className="flex-1 p-4 overflow-hidden flex flex-col min-h-[150px]">
                    <h3 className="text-stone-500 text-xs uppercase font-bold mb-2 flex items-center gap-1"><Info size={12}/> Game Log</h3>
                    <div ref={scrollRef} className="flex-1 overflow-y-auto space-y-1 text-xs text-stone-300 font-mono bg-black/20 p-2 rounded">
                        {gameState.gameLog.map((log, i) => (
                            <div key={i} className="border-b border-stone-800/50 pb-1 last:border-0">{log}</div>
                        ))}
                    </div>
                </div>
            </div>

            {/* Main Game Area */}
            <div className="flex-1 relative bg-[#1a1a1a]">
                {gameState.phase === GamePhase.SETUP ? renderSetup() : (
                    <>
                        <div className="absolute inset-0 p-8 pb-32">
                             <Table gameState={gameState} />
                        </div>
                        {renderTrumpSelection()}
                        {renderBiddingControls()}
                        {canReveal && (
                             <div className="absolute bottom-44 left-1/2 -translate-x-1/2 z-40 animate-in slide-in-from-bottom-5">
                                 <button 
                                    onClick={revealTrump}
                                    className="flex items-center gap-2 bg-purple-600 hover:bg-purple-500 text-white font-bold py-3 px-8 rounded-full shadow-lg border-2 border-purple-400 animate-pulse hover:animate-none"
                                 >
                                     <Eye size={20} /> Reveal Trump
                                 </button>
                             </div>
                        )}

                        <div className="absolute bottom-6 left-1/2 -translate-x-1/2 flex gap-[-4rem] z-30 perspective-1000">
                            <div className={`flex -space-x-12 hover:space-x-[-2rem] transition-all duration-300 p-4 ${gameState.isHandsDown && gameState.highestBidder !== 1 && myPlayer.team === gameState.players.find(p => p.id === gameState.highestBidder)?.team ? 'opacity-50 grayscale pointer-events-none' : ''}`}>
                                {myPlayer.hand.map((card) => {
                                    const valid = gameState.phase === GamePhase.PLAYING && myTurn && canPlayCard(card, myPlayer.hand, gameState.leadSuit, gameState.trumpSuit, gameState.isTrumpRevealed);
                                    return (
                                        <Card 
                                            key={card.id} card={card} playable={valid}
                                            onClick={() => valid && playCard(1, card)}
                                        />
                                    );
                                })}
                            </div>
                        </div>
                    </>
                )}
            </div>
        </div>
    );
};

export default App;