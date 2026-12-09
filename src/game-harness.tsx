import React, { useMemo } from 'react';
import { createRoot } from 'react-dom/client';
import { SecretWordGame } from './components/games/SecretWordGame';
import { CosmicMatchGame } from './components/games/CosmicMatchGame';
import { DailySpinWheel } from './components/games/DailySpinWheel';
import { ArcadeHubModal } from './components/games/ArcadeHubModal';
import { MysteryChestRoom } from './components/rewards/MysteryChestRoom';
import { buildSecretWordLevel } from './lib/secretWordEngine';
import './harness.css';

const params = new URLSearchParams(window.location.search);
const date = params.get('date') || '2026-12-09';
const levelIndex = Number(params.get('level') || 0);
const game = params.get('game') || 'secret';

const Harness = () => {
  const level = useMemo(() => buildSecretWordLevel(date, levelIndex), []);
  (window as unknown as Record<string, unknown>).__harnessLevel = level;

  return (
    <div className="min-h-screen w-full bg-[#031717] px-3 py-4">
      {game === 'room' ? (
        <MysteryChestRoom userId="harness-player" isDailyClaimed={false} onBackToLobby={() => {}} onRewardClaimed={() => {}} streakDays={3} />
      ) : game === 'hub' ? (
        <ArcadeHubModal isOpen onClose={() => {}} userId="harness-player" />
      ) : game === 'cosmic' ? (
        <CosmicMatchGame userId="harness-player" onClose={() => {}} onComplete={() => {}} />
      ) : game === 'wheel' ? (
        <DailySpinWheel userId="harness-player" onClose={() => {}} />
      ) : (
        <SecretWordGame
          initialDate={date}
          levelIndex={levelIndex}
          userId="harness-player"
          onClose={() => {}}
          onComplete={() => {}}
        />
      )}
    </div>
  );
};

createRoot(document.getElementById('root')!).render(<Harness />);
