import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { vinylAudio } from './audio/vinylAudioEngine';
import { CollectionDrawer } from './components/CollectionDrawer';
import { HeaderBar } from './components/HeaderBar';
import { PlayerFooter } from './components/PlayerFooter';
import { SleeveStack } from './components/SleeveStack';
import { Turntable } from './components/Turntable';
import { INITIAL_ALBUMS } from './data/albums';
import { hydrateAlbumWithRealAudio } from './services/musicCatalog';
import type { Album, RecordStage, TonearmStage, TurntableSpeed } from './types/vinyl';

export function App() {
  const [albums, setAlbums] = useState<Album[]>(INITIAL_ALBUMS);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [side, setSide] = useState<'A' | 'B'>('A');
  const [recordStage, setRecordStage] = useState<RecordStage>('pulled');
  const [tonearmStage, setTonearmStage] = useState<TonearmStage>('parked');
  const [isSpinning, setIsSpinning] = useState(false);
  const [rpm, setRpm] = useState<TurntableSpeed>(33);

  const [currentTrackIndex, setCurrentTrackIndex] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [volume, setVolume] = useState(0.72);
  const [isMuted, setIsMuted] = useState(false);
  const [vinylCrackleEnabled, setVinylCrackleEnabled] = useState(true);

  const [platterAngleDeg, setPlatterAngleDeg] = useState(0);
  const [isDraggingRecord, setIsDraggingRecord] = useState(false);
  const [isCollectionOpen, setIsCollectionOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const dropZoneRef = useRef<HTMLDivElement | null>(null);

  const selectedAlbum = albums[selectedIndex] ?? albums[0];
  const activeTracks = useMemo(() => {
    if (side === 'B' && selectedAlbum.sideBTracks && selectedAlbum.sideBTracks.length > 0) {
      return selectedAlbum.sideBTracks;
    }
    return selectedAlbum.tracks;
  }, [selectedAlbum, side]);

  const currentTrack = activeTracks[currentTrackIndex] ?? activeTracks[0];
  const currentEffectiveDuration = currentTrack.audioUrl
    ? currentTrack.playableDuration ?? currentTrack.duration
    : currentTrack.duration;
  const isPlaying = isSpinning && tonearmStage === 'dropped' && recordStage === 'platter';

  // Compute overall progress across active side (0..1) for authentic tonearm tracking
  const sideProgress = useMemo(() => {
    const totalDur = Math.max(1, activeTracks.reduce((acc, t) => acc + t.duration, 0));
    const priorDur = activeTracks
      .slice(0, currentTrackIndex)
      .reduce((acc, t) => acc + t.duration, 0);
    const trackFrac =
      currentEffectiveDuration > 0
        ? Math.max(0, Math.min(1, currentTime / currentEffectiveDuration))
        : 0;
    return Math.max(0, Math.min(1, (priorDur + trackFrac * currentTrack.duration) / totalDur));
  }, [activeTracks, currentEffectiveDuration, currentTime, currentTrack.duration, currentTrackIndex]);

  // Hydrate built-in albums with real Apple Music AAC streams on startup
  useEffect(() => {
    let cancelled = false;
    const hydrateAll = async () => {
      // Prioritize first album (AM) immediately
      try {
        const first = await hydrateAlbumWithRealAudio(INITIAL_ALBUMS[0]);
        if (!cancelled) {
          setAlbums((prev) => prev.map((a) => (a.id === first.id ? first : a)));
        }
      } catch {
        // Offline fallback keeps built-in synth working seamlessly
      }

      // Hydrate remaining albums in parallel
      await Promise.allSettled(
        INITIAL_ALBUMS.slice(1).map(async (album) => {
          const hydrated = await hydrateAlbumWithRealAudio(album);
          if (!cancelled) {
            setAlbums((prev) => prev.map((a) => (a.id === hydrated.id ? hydrated : a)));
          }
        })
      );
    };
    void hydrateAll();
    return () => {
      cancelled = true;
    };
  }, []);

  // Refs for smooth 60fps animation loop without resetting RAF
  const physicsRef = useRef({
    isSpinning,
    isPlaying,
    rpm,
    velocityDegPerSec: 0,
    angleDeg: 0,
    currentTrackIndex,
    currentTime,
    activeTracks,
  });

  useEffect(() => {
    physicsRef.current.isSpinning = isSpinning;
    physicsRef.current.isPlaying = isPlaying;
    physicsRef.current.rpm = rpm;
    physicsRef.current.currentTrackIndex = currentTrackIndex;
    physicsRef.current.currentTime = currentTime;
    physicsRef.current.activeTracks = activeTracks;
  }, [isSpinning, isPlaying, rpm, currentTrackIndex, currentTime, activeTracks]);

  // Keep audio engine parameters synced
  const prevHydratedRef = useRef<{ id: string; url?: string }>({
    id: currentTrack.id,
    url: currentTrack.audioUrl,
  });

  useEffect(() => {
    const prev = prevHydratedRef.current;
    if (
      isPlaying &&
      prev.id === currentTrack.id &&
      !prev.url &&
      currentTrack.audioUrl
    ) {
      vinylAudio.start(currentTrack, currentTime, true);
    }
    prevHydratedRef.current = { id: currentTrack.id, url: currentTrack.audioUrl };
  }, [currentTime, currentTrack, isPlaying]);

  useEffect(() => {
    vinylAudio.setVolume(volume);
  }, [volume]);

  useEffect(() => {
    vinylAudio.setMuted(isMuted);
  }, [isMuted]);

  useEffect(() => {
    vinylAudio.setSpeed(rpm);
  }, [rpm]);

  useEffect(() => {
    vinylAudio.setCrackleEnabled(vinylCrackleEnabled);
  }, [vinylCrackleEnabled]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Platter motor physics + playback clock loop
  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.08, (now - lastTs) / 1000);
      lastTs = now;

      const state = physicsRef.current;
      const targetVel = state.isSpinning ? (state.rpm === 45 ? 270 : 200) : 0;
      const rate = state.isSpinning ? 6.5 : 3.2;
      state.velocityDegPerSec += (targetVel - state.velocityDegPerSec) * Math.min(1, dt * rate);

      if (Math.abs(state.velocityDegPerSec) > 0.2) {
        state.angleDeg = (state.angleDeg + state.velocityDegPerSec * dt) % 360;
        setPlatterAngleDeg(state.angleDeg);
      }

      if (state.isPlaying) {
        const speedMult = state.rpm === 45 ? 45 / 33.3333 : 1;
        const activeTrack = state.activeTracks[state.currentTrackIndex];
        if (activeTrack) {
          const realClock = vinylAudio.getRealAudioClock();
          const advanceOrFinishSide = (endedDuration: number) => {
            if (state.currentTrackIndex + 1 < state.activeTracks.length) {
              const nextIdx = state.currentTrackIndex + 1;
              const nextTr = state.activeTracks[nextIdx];
              state.currentTrackIndex = nextIdx;
              state.currentTime = 0;
              setCurrentTrackIndex(nextIdx);
              setCurrentTime(0);
              vinylAudio.start(nextTr, 0, true);
            } else {
              state.currentTime = endedDuration;
              setCurrentTime(endedDuration);
              setIsSpinning(false);
              setTonearmStage('parked');
              vinylAudio.playNeedleLift();
              vinylAudio.pause();
            }
          };

          if (realClock.active) {
            const effectiveDur =
              realClock.duration ?? activeTrack.playableDuration ?? activeTrack.duration;
            if (
              realClock.ended ||
              (realClock.duration && realClock.currentTime >= realClock.duration - 0.08)
            ) {
              advanceOrFinishSide(effectiveDur);
            } else if (!realClock.paused) {
              state.currentTime = realClock.currentTime;
              setCurrentTime(realClock.currentTime);
            }
          } else {
            const nextTime = state.currentTime + dt * speedMult;
            if (nextTime >= activeTrack.duration) {
              advanceOrFinishSide(activeTrack.duration);
            } else {
              state.currentTime = nextTime;
              setCurrentTime(nextTime);
            }
          }
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const handlePlaceRecord = useCallback(() => {
    vinylAudio.playRecordPlace();
    setRecordStage('platter');
    setTonearmStage('cued');
  }, []);

  const handlePullRecord = useCallback(() => {
    vinylAudio.playButtonClick();
    setRecordStage('pulled');
  }, []);

  const handleRemoveRecord = useCallback(() => {
    if (isSpinning) return;
    vinylAudio.playButtonClick();
    setTonearmStage('parked');
    setRecordStage('pulled');
  }, [isSpinning]);

  const handleToggleNeedle = useCallback(() => {
    if (recordStage !== 'platter') {
      vinylAudio.playRecordPlace();
      setRecordStage('platter');
      setTonearmStage('cued');
      return;
    }

    if (tonearmStage === 'dropped') {
      vinylAudio.playNeedleLift();
      setTonearmStage('cued');
      setIsSpinning(false);
      vinylAudio.pause();
    } else {
      vinylAudio.playNeedleDrop();
      setTonearmStage('dropped');
      setIsSpinning(true);
      vinylAudio.start(currentTrack, currentTime, true);
    }
  }, [currentTime, currentTrack, recordStage, tonearmStage]);

  const handleToggleStart = useCallback(() => {
    vinylAudio.playButtonClick();
    if (isPlaying) {
      vinylAudio.playNeedleLift();
      setIsSpinning(false);
      setTonearmStage('cued');
      vinylAudio.pause();
      return;
    }

    if (recordStage !== 'platter') {
      vinylAudio.playRecordPlace();
      setRecordStage('platter');
    }
    vinylAudio.playNeedleDrop();
    setTonearmStage('dropped');
    setIsSpinning(true);
    vinylAudio.start(currentTrack, currentTime, true);
  }, [currentTime, currentTrack, isPlaying, recordStage]);

  const handleTogglePlay = useCallback(() => {
    if (isPlaying) {
      vinylAudio.playNeedleLift();
      setIsSpinning(false);
      setTonearmStage('cued');
      vinylAudio.pause();
    } else {
      if (recordStage !== 'platter') {
        vinylAudio.playRecordPlace();
        setRecordStage('platter');
      }
      vinylAudio.playNeedleDrop();
      setTonearmStage('dropped');
      setIsSpinning(true);
      vinylAudio.start(currentTrack, currentTime, true);
    }
  }, [currentTime, currentTrack, isPlaying, recordStage]);

  const handleSpeedChange = useCallback((speed: TurntableSpeed) => {
    vinylAudio.playButtonClick();
    setRpm(speed);
  }, []);

  const handleVolumeChange = useCallback((nextVol: number) => {
    const clamped = Math.max(0, Math.min(1, nextVol));
    setVolume(clamped);
    if (clamped > 0.01 && isMuted) {
      setIsMuted(false);
    }
  }, [isMuted]);

  const handleToggleMute = useCallback(() => {
    vinylAudio.playButtonClick();
    setIsMuted((prev) => !prev);
  }, []);

  const switchAlbum = useCallback(
    (nextIdx: number, trackIdx = 0, autoStart = false, targetSide: 'A' | 'B' = 'A') => {
      vinylAudio.playButtonClick();
      vinylAudio.pause();
      const targetAlbum = albums[nextIdx];
      const useSideB =
        targetSide === 'B' && targetAlbum.sideBTracks && targetAlbum.sideBTracks.length > 0;
      const sideTracks = useSideB ? targetAlbum.sideBTracks! : targetAlbum.tracks;

      setSelectedIndex(nextIdx);
      setSide(useSideB ? 'B' : 'A');
      setCurrentTrackIndex(trackIdx);
      setCurrentTime(0);
      setRpm(targetAlbum.rpmDefault);

      if (autoStart) {
        const targetTrack = sideTracks[trackIdx] ?? sideTracks[0];
        vinylAudio.playRecordPlace();
        setRecordStage('platter');
        setTonearmStage('dropped');
        setIsSpinning(true);
        vinylAudio.playNeedleDrop();
        vinylAudio.start(targetTrack, 0, true);
      } else {
        setIsSpinning(false);
        setTonearmStage('parked');
        setRecordStage('pulled');
      }
    },
    [albums]
  );

  const handlePrevAlbum = useCallback(() => {
    if (albums.length <= 1) return;
    const nextIdx = (selectedIndex - 1 + albums.length) % albums.length;
    switchAlbum(nextIdx, 0, isPlaying || recordStage === 'platter', 'A');
  }, [albums.length, isPlaying, recordStage, selectedIndex, switchAlbum]);

  const handleNextAlbum = useCallback(() => {
    if (albums.length <= 1) return;
    const nextIdx = (selectedIndex + 1) % albums.length;
    switchAlbum(nextIdx, 0, isPlaying || recordStage === 'platter', 'A');
  }, [albums.length, isPlaying, recordStage, selectedIndex, switchAlbum]);

  const handleFlipSide = useCallback(() => {
    if (!selectedAlbum.sideBTracks || selectedAlbum.sideBTracks.length === 0) return;
    vinylAudio.playButtonClick();
    const nextSide = side === 'A' ? 'B' : 'A';
    const nextTracks = nextSide === 'B' ? selectedAlbum.sideBTracks : selectedAlbum.tracks;
    const firstTrack = nextTracks[0];

    setSide(nextSide);
    setCurrentTrackIndex(0);
    setCurrentTime(0);
    physicsRef.current.currentTrackIndex = 0;
    physicsRef.current.currentTime = 0;

    if ((isPlaying || recordStage === 'platter') && firstTrack) {
      vinylAudio.playNeedleDrop();
      setRecordStage('platter');
      setTonearmStage('dropped');
      setIsSpinning(true);
      vinylAudio.start(firstTrack, 0, true);
    } else {
      vinylAudio.pause();
      setIsSpinning(false);
      setTonearmStage('parked');
    }
  }, [isPlaying, recordStage, selectedAlbum.sideBTracks, selectedAlbum.tracks, side]);

  const jumpToTrack = useCallback(
    (trackIdx: number, timeSec = 0) => {
      const clampedIdx = Math.max(0, Math.min(activeTracks.length - 1, trackIdx));
      const targetTrack = activeTracks[clampedIdx];
      const maxDur = targetTrack.audioUrl
        ? targetTrack.playableDuration ?? targetTrack.duration
        : targetTrack.duration;
      const clampedTime = Math.max(0, Math.min(maxDur - 0.5, timeSec));

      setCurrentTrackIndex(clampedIdx);
      setCurrentTime(clampedTime);
      physicsRef.current.currentTrackIndex = clampedIdx;
      physicsRef.current.currentTime = clampedTime;

      if (recordStage !== 'platter') {
        vinylAudio.playRecordPlace();
        setRecordStage('platter');
      }
      if (tonearmStage !== 'dropped') {
        vinylAudio.playNeedleDrop();
        setTonearmStage('dropped');
      }
      setIsSpinning(true);
      vinylAudio.start(targetTrack, clampedTime, true);
    },
    [activeTracks, recordStage, tonearmStage]
  );

  const handlePrevTrack = useCallback(() => {
    vinylAudio.playButtonClick();
    if (currentTime > 3) {
      jumpToTrack(currentTrackIndex, 0);
    } else {
      const prevIdx = (currentTrackIndex - 1 + activeTracks.length) % activeTracks.length;
      jumpToTrack(prevIdx, 0);
    }
  }, [activeTracks.length, currentTime, currentTrackIndex, jumpToTrack]);

  const handleNextTrack = useCallback(() => {
    vinylAudio.playButtonClick();
    const nextIdx = (currentTrackIndex + 1) % activeTracks.length;
    jumpToTrack(nextIdx, 0);
  }, [activeTracks.length, currentTrackIndex, jumpToTrack]);

  const handleSeek = useCallback(
    (seconds: number) => {
      const clamped = Math.max(0, Math.min(currentEffectiveDuration, seconds));
      setCurrentTime(clamped);
      physicsRef.current.currentTime = clamped;
      vinylAudio.seek(clamped);
    },
    [currentEffectiveDuration]
  );

  const handleGrooveClick = useCallback(
    (trackIdx: number, progressInTrack: number) => {
      const target = activeTracks[trackIdx];
      if (!target) return;
      const maxDur = target.audioUrl ? target.playableDuration ?? target.duration : target.duration;
      // Clicking a new track starts it from 0:00; clicking the active track seeks inside it
      const targetTime = trackIdx !== currentTrackIndex ? 0 : progressInTrack * maxDur;
      setCurrentTrackIndex(trackIdx);
      setCurrentTime(targetTime);
      physicsRef.current.currentTrackIndex = trackIdx;
      physicsRef.current.currentTime = targetTime;

      vinylAudio.playNeedleDrop();
      setTonearmStage('dropped');
      setIsSpinning(true);
      vinylAudio.start(target, targetTime, true);
    },
    [activeTracks, currentTrackIndex]
  );

  const handleArmScrub = useCallback(
    (progressRatio: number) => {
      const totalDur = Math.max(1, activeTracks.reduce((acc, t) => acc + t.duration, 0));
      let targetGlobal = progressRatio * totalDur;
      let idx = 0;
      for (let i = 0; i < activeTracks.length; i++) {
        if (targetGlobal <= activeTracks[i].duration || i === activeTracks.length - 1) {
          idx = i;
          break;
        }
        targetGlobal -= activeTracks[i].duration;
      }
      const targetTrack = activeTracks[idx];
      const trackFrac = targetTrack.duration > 0 ? targetGlobal / targetTrack.duration : 0;
      const maxPlayable = targetTrack.audioUrl
        ? targetTrack.playableDuration ?? targetTrack.duration
        : targetTrack.duration;
      const targetTime = Math.max(0, Math.min(maxPlayable - 1, trackFrac * maxPlayable));

      setCurrentTrackIndex(idx);
      setCurrentTime(targetTime);
      physicsRef.current.currentTrackIndex = idx;
      physicsRef.current.currentTime = targetTime;

      vinylAudio.playNeedleDrop();
      setTonearmStage('dropped');
      setIsSpinning(true);
      vinylAudio.start(targetTrack, targetTime, true);
    },
    [activeTracks]
  );

  const handleParkArm = useCallback(() => {
    if (tonearmStage === 'dropped') {
      vinylAudio.playNeedleLift();
    }
    setTonearmStage('parked');
    setIsSpinning(false);
    vinylAudio.pause();
  }, [tonearmStage]);

  const handleToggleFullscreen = useCallback(() => {
    if (!document.fullscreenElement) {
      void document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      void document.exitFullscreen?.().catch(() => {});
    }
  }, []);

  const handleAddCustomAlbum = useCallback(
    (newAlbum: Album, autoPlay = false) => {
      setAlbums((prev) => [newAlbum, ...prev]);
      vinylAudio.pause();
      setSelectedIndex(0);
      setSide('A');
      setCurrentTrackIndex(0);
      setCurrentTime(0);
      setRecordStage('platter');
      setIsCollectionOpen(false);

      if (autoPlay && newAlbum.tracks[0]) {
        vinylAudio.playRecordPlace();
        vinylAudio.playNeedleDrop();
        setTonearmStage('dropped');
        setIsSpinning(true);
        vinylAudio.start(newAlbum.tracks[0], 0, true);
      } else {
        setTonearmStage('cued');
        setIsSpinning(false);
      }
    },
    []
  );

  const handleAttachTrackAudio = useCallback(
    (albumId: string, trackId: string, audioUrl: string, durationSec: number) => {
      let updatedTargetTrack: typeof currentTrack | null = null;
      setAlbums((prev) =>
        prev.map((alb) => {
          if (alb.id !== albumId) return alb;
          const patchList = (list: typeof alb.tracks) =>
            list.map((tr) => {
              if (tr.id !== trackId) return tr;
              const nextTr = {
                ...tr,
                audioUrl,
                isPreview: false,
                duration: durationSec,
                playableDuration: durationSec,
              };
              updatedTargetTrack = nextTr;
              return nextTr;
            });
          return {
            ...alb,
            tracks: patchList(alb.tracks),
            sideBTracks: alb.sideBTracks ? patchList(alb.sideBTracks) : undefined,
          };
        })
      );

      if (isPlaying && currentTrack.id === trackId && updatedTargetTrack) {
        setCurrentTime(0);
        vinylAudio.start(updatedTargetTrack, 0, true);
      }
    },
    [currentTrack.id, isPlaying]
  );

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      if (e.code === 'Space') {
        e.preventDefault();
        handleTogglePlay();
      } else if (e.code === 'ArrowRight' && e.shiftKey) {
        handleNextAlbum();
      } else if (e.code === 'ArrowLeft' && e.shiftKey) {
        handlePrevAlbum();
      } else if (e.code === 'ArrowRight') {
        handleNextTrack();
      } else if (e.code === 'ArrowLeft') {
        handlePrevTrack();
      } else if (e.key.toLowerCase() === 'm') {
        handleToggleMute();
      } else if (e.key.toLowerCase() === 'c') {
        setIsCollectionOpen((v) => !v);
      } else if (e.key.toLowerCase() === 'f') {
        handleToggleFullscreen();
      } else if (e.key === 'Escape' && isCollectionOpen) {
        setIsCollectionOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    handleNextAlbum,
    handleNextTrack,
    handlePrevAlbum,
    handlePrevTrack,
    handleToggleFullscreen,
    handleToggleMute,
    handleTogglePlay,
    isCollectionOpen,
  ]);

  return (
    <div className="studio-backdrop min-h-screen lg:h-screen flex flex-col justify-between overflow-x-hidden lg:overflow-hidden">
      {/* Top Bar with Centered Spotify-Style Live Karaoke */}
      <HeaderBar
        isFullscreen={isFullscreen}
        artist={selectedAlbum.artist}
        track={currentTrack}
        accentColor={selectedAlbum.labelColor}
        currentTime={currentTime}
        isPlaying={isPlaying}
        onSeek={handleSeek}
        onResetHome={() => setIsCollectionOpen(false)}
        onOpenCollection={() => setIsCollectionOpen(true)}
        onToggleFullscreen={handleToggleFullscreen}
      />

      {/* Main Studio Stage */}
      <main className="relative flex-1 min-h-0 px-6 md:px-9 py-2 flex flex-col lg:flex-row items-center lg:items-stretch justify-between gap-6 lg:gap-4 max-w-[1680px] w-full mx-auto">
        {/* Left: Album Sleeve Stack + Selected Album Metadata */}
        <section className="w-full lg:w-[30%] lg:min-w-[270px] lg:max-w-[430px] flex flex-col justify-between py-2 lg:py-4 z-30">
          <SleeveStack
            albums={albums}
            selectedIndex={selectedIndex}
            activeTracks={activeTracks}
            side={side}
            recordStage={recordStage}
            rpm={rpm}
            onPrevAlbum={handlePrevAlbum}
            onNextAlbum={handleNextAlbum}
            onPlaceRecord={handlePlaceRecord}
            onPullRecord={handlePullRecord}
            onFlipSide={handleFlipSide}
            onDragStateChange={setIsDraggingRecord}
            dropZoneRef={dropZoneRef}
          />
        </section>

        {/* Right: Photorealistic Walnut & Brushed-Aluminum Turntable */}
        <section className="w-full lg:flex-1 flex items-center justify-center lg:justify-end min-h-0 z-20">
          <div
            className="w-full"
            style={{
              maxWidth: 'min(100%, calc((100vh - 196px) * 1.5238))',
            }}
          >
            <Turntable
              album={selectedAlbum}
              tracks={activeTracks}
              side={side}
              recordStage={recordStage}
              tonearmStage={tonearmStage}
              isSpinning={isSpinning}
              rpm={rpm}
              platterAngleDeg={platterAngleDeg}
              currentTrackIndex={currentTrackIndex}
              sideProgress={sideProgress}
              volume={volume}
              isMuted={isMuted}
              isDraggingRecord={isDraggingRecord}
              onPlaceRecord={handlePlaceRecord}
              onRemoveRecord={handleRemoveRecord}
              onToggleNeedle={handleToggleNeedle}
              onToggleStart={handleToggleStart}
              onSpeedChange={handleSpeedChange}
              onVolumeChange={handleVolumeChange}
              onGrooveClick={handleGrooveClick}
              onArmScrub={handleArmScrub}
              onParkArm={handleParkArm}
              dropZoneRef={dropZoneRef}
            />
          </div>
        </section>
      </main>

      {/* Bottom Audio Player Bar */}
      <PlayerFooter
        album={selectedAlbum}
        track={currentTrack}
        isPlaying={isPlaying}
        currentTime={currentTime}
        volume={volume}
        isMuted={isMuted}
        onTogglePlay={handleTogglePlay}
        onPrevTrack={handlePrevTrack}
        onNextTrack={handleNextTrack}
        onSeek={handleSeek}
        onVolumeChange={handleVolumeChange}
        onToggleMute={handleToggleMute}
      />

      {/* Slide-over Collection & Custom Vinyl Uploader */}
      <CollectionDrawer
        isOpen={isCollectionOpen}
        albums={albums}
        selectedAlbumId={selectedAlbum.id}
        activeSide={side}
        currentTrackIndex={currentTrackIndex}
        vinylCrackleEnabled={vinylCrackleEnabled}
        onClose={() => setIsCollectionOpen(false)}
        onSelectAlbum={(albumId, trackIdx, targetSide) => {
          const idx = albums.findIndex((a) => a.id === albumId);
          if (idx !== -1) {
            switchAlbum(idx, trackIdx ?? 0, true, targetSide ?? 'A');
            setIsCollectionOpen(false);
          }
        }}
        onToggleCrackle={() => setVinylCrackleEnabled((v) => !v)}
        onAddCustomAlbum={handleAddCustomAlbum}
        onAttachTrackAudio={handleAttachTrackAudio}
      />
    </div>
  );
}

export default App;
