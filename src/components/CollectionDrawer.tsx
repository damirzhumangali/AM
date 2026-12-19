import React, { useState } from 'react';
import { formatTime } from '../data/albums';
import {
  buildAlbumFromAudiusCandidate,
  buildAlbumFromItunesCandidate,
  searchFullLengthAudiusTracks,
  searchRealMusicAlbums,
  type SearchAlbumCandidate,
  type SearchAudiusTrackCandidate,
} from '../services/musicCatalog';
import type { Album, Track } from '../types/vinyl';
import { AlbumArtwork } from './AlbumArtwork';

interface CollectionDrawerProps {
  isOpen: boolean;
  albums: Album[];
  selectedAlbumId: string;
  activeSide: 'A' | 'B';
  currentTrackIndex: number;
  vinylCrackleEnabled: boolean;
  onClose: () => void;
  onSelectAlbum: (albumId: string, trackIndex?: number, side?: 'A' | 'B') => void;
  onToggleCrackle: () => void;
  onAddCustomAlbum: (album: Album, autoPlay?: boolean) => void;
  onAttachTrackAudio: (
    albumId: string,
    trackId: string,
    audioUrl: string,
    durationSec: number
  ) => void;
}

const LABEL_SWATCHES = ['#F05B0E', '#2B5B84', '#C93821', '#232226', '#5B3A6E', '#D67C3E'];

export const CollectionDrawer: React.FC<CollectionDrawerProps> = ({
  isOpen,
  albums,
  selectedAlbumId,
  activeSide,
  currentTrackIndex,
  vinylCrackleEnabled,
  onClose,
  onSelectAlbum,
  onToggleCrackle,
  onAddCustomAlbum,
  onAttachTrackAudio,
}) => {
  const [searchMode, setSearchMode] = useState<'itunes' | 'audius'>('itunes');
  const [searchQuery, setSearchQuery] = useState('');
  const [itunesResults, setItunesResults] = useState<SearchAlbumCandidate[]>([]);
  const [audiusResults, setAudiusResults] = useState<SearchAudiusTrackCandidate[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [loadingCollectionId, setLoadingCollectionId] = useState<number | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);

  const [showAddForm, setShowAddForm] = useState(false);
  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [year, setYear] = useState('2026');
  const [labelColor, setLabelColor] = useState('#F05B0E');
  const [coverUrl, setCoverUrl] = useState<string | undefined>(undefined);
  const [pendingTracks, setPendingTracks] = useState<Track[]>([]);

  if (!isOpen) return null;

  const runSearch = async (mode: 'itunes' | 'audius', queryText: string) => {
    const q = queryText.trim();
    if (mode === 'itunes' && !q) {
      setItunesResults([]);
      setSearchError(null);
      return;
    }
    setIsSearching(true);
    setSearchError(null);
    try {
      if (mode === 'itunes') {
        const results = await searchRealMusicAlbums(q);
        setItunesResults(results);
        setAudiusResults([]);
        if (results.length === 0) {
          setSearchError('Ничего не найдено. Попробуйте другой запрос.');
        }
      } else {
        const results = await searchFullLengthAudiusTracks(q);
        setAudiusResults(results);
        setItunesResults([]);
        if (results.length === 0) {
          setSearchError('В Audius ничего не найдено по этому запросу.');
        }
      }
    } catch {
      setSearchError('Не удалось подключиться к каталогу. Проверьте сеть.');
    } finally {
      setIsSearching(false);
    }
  };

  const handleSearchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await runSearch(searchMode, searchQuery);
  };

  const handleSwitchSearchMode = (mode: 'itunes' | 'audius') => {
    setSearchMode(mode);
    setSearchError(null);
    setItunesResults([]);
    setAudiusResults([]);
    if (mode === 'audius' || searchQuery.trim()) {
      void runSearch(mode, searchQuery);
    }
  };

  const handlePickItunesResult = async (candidate: SearchAlbumCandidate) => {
    const existing = albums.find((a) => a.itunesCollectionId === candidate.collectionId);
    if (existing) {
      onSelectAlbum(existing.id, 0, 'A');
      return;
    }
    setLoadingCollectionId(candidate.collectionId);
    try {
      const builtAlbum = await buildAlbumFromItunesCandidate(candidate);
      onAddCustomAlbum(builtAlbum, true);
      setItunesResults([]);
      setSearchQuery('');
    } catch {
      setSearchError('Не удалось загрузить треки альбома.');
    } finally {
      setLoadingCollectionId(null);
    }
  };

  const handlePickAudiusResult = (candidate: SearchAudiusTrackCandidate) => {
    const existing = albums.find((a) => a.id === `audius-album-${candidate.id}`);
    if (existing) {
      onSelectAlbum(existing.id, 0, 'A');
      return;
    }
    const built = buildAlbumFromAudiusCandidate(candidate, audiusResults);
    onAddCustomAlbum(built, true);
    setAudiusResults([]);
    setSearchQuery('');
  };

  const handleAudioFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    Array.from(files).forEach((file, idx) => {
      const url = URL.createObjectURL(file);
      const audio = new Audio(url);
      const cleanName = file.name.replace(/\.[^/.]+$/, '');
      audio.addEventListener('loadedmetadata', () => {
        const dur =
          Number.isFinite(audio.duration) && audio.duration > 0 ? Math.round(audio.duration) : 180;
        setPendingTracks((prev) => [
          ...prev,
          {
            id: `custom-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
            title: cleanName,
            duration: dur,
            playableDuration: dur,
            isPreview: false,
            audioUrl: url,
            synthPreset: {
              style: 'lofi-soul',
              bpm: 95,
              rootMidi: 45,
              scale: [0, 3, 5, 7, 10],
              chords: [[0, 3, 7, 10]],
              bassPattern: [0],
              leadPattern: [null],
            },
          },
        ]);
      });
    });
  };

  const handleCoverFile = (files: FileList | null) => {
    if (!files || !files[0]) return;
    const url = URL.createObjectURL(files[0]);
    setCoverUrl(url);
  };

  const handleCreateCustomAlbum = (e: React.FormEvent) => {
    e.preventDefault();
    if (pendingTracks.length === 0) return;
    const newAlbum: Album = {
      id: `custom-album-${Date.now()}`,
      title: title.trim() || 'Моя пластинка',
      artist: artist.trim() || 'Локальная запись',
      year: parseInt(year, 10) || new Date().getFullYear(),
      genre: 'Custom LP',
      sleeveTheme: 'custom',
      sleeveColor: '#252321',
      sleeveSecondaryColor: '#F3EEE8',
      customCoverUrl: coverUrl,
      labelColor,
      labelTextColor:
        labelColor === '#232226' || labelColor === '#2B5B84' || labelColor === '#5B3A6E'
          ? '#F6F1EA'
          : '#181410',
      rpmDefault: 33,
      tracks: pendingTracks,
    };

    onAddCustomAlbum(newAlbum, false);
    setTitle('');
    setArtist('');
    setCoverUrl(undefined);
    setPendingTracks([]);
    setShowAddForm(false);
  };

  const handleAttachFileToTrack = (albumId: string, trackId: string, file: File | undefined) => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    const probe = new Audio(url);
    probe.addEventListener('loadedmetadata', () => {
      const dur =
        Number.isFinite(probe.duration) && probe.duration > 0 ? Math.round(probe.duration) : 180;
      onAttachTrackAudio(albumId, trackId, url, dur);
    });
  };

  const renderTrackButton = (
    albumId: string,
    tr: Track,
    tIdx: number,
    targetSide: 'A' | 'B'
  ) => {
    const isTrackActive =
      albumId === selectedAlbumId && activeSide === targetSide && currentTrackIndex === tIdx;
    return (
      <div
        key={tr.id}
        className={`group flex items-center justify-between px-2.5 py-1.5 rounded-lg text-[12.5px] transition-colors ${
          isTrackActive
            ? 'bg-[#F05B0E]/12 text-[#C84504] font-semibold'
            : 'text-[#39332E] hover:bg-black/5'
        }`}
      >
        <button
          type="button"
          onClick={() => onSelectAlbum(albumId, tIdx, targetSide)}
          className="flex-1 min-w-0 text-left truncate pr-2 cursor-pointer"
        >
          <span className="inline-block w-4 text-[#7D7369] tabular-nums">{tIdx + 1}.</span>
          {tr.title}
        </button>
        <span className="flex items-center gap-1.5 shrink-0">
          {tr.audioUrl && (
            <span
              className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                tr.isPreview
                  ? 'bg-black/5 text-[#5D544C]'
                  : 'bg-[#F05B0E]/15 text-[#B83E02]'
              }`}
            >
              {tr.isPreview ? '30с превью' : 'Полный'}
            </span>
          )}
          <label
            title="Прикрепить свой MP3 / WAV к этому треку"
            onClick={(e) => e.stopPropagation()}
            className="opacity-0 group-hover:opacity-100 focus-within:opacity-100 px-1.5 py-0.5 rounded bg-white/80 border border-[#241E19]/15 text-[10px] font-semibold text-[#2A2520] hover:border-[#F05B0E] hover:text-[#F05B0E] transition cursor-pointer"
          >
            + MP3
            <input
              type="file"
              accept="audio/*"
              onChange={(e) => handleAttachFileToTrack(albumId, tr.id, e.target.files?.[0])}
              className="hidden"
            />
          </label>
          <span className="tabular-nums text-[#746B62] w-9 text-right">
            {formatTime(tr.duration)}
          </span>
        </span>
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-[#1B1612]/35 backdrop-blur-[3px] transition-opacity"
        onClick={onClose}
      />

      {/* Slide-over drawer */}
      <aside className="relative z-10 w-full max-w-[480px] h-full bg-[#F2E8DD] border-l border-[#241E19]/15 shadow-[-24px_0_54px_rgba(24,15,9,0.22)] flex flex-col">
        {/* Drawer Header */}
        <div className="px-6 py-4 border-b border-[#241E19]/12 flex items-center justify-between">
          <div>
            <h2 className="text-[20px] font-extrabold text-[#181512] tracking-tight">
              Коллекция пластинок
            </h2>
            <p className="text-[12px] text-[#645C54] mt-0.5">
              {albums.length} пластинок · Apple Music, Audius (полные) и свои MP3
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть коллекцию"
            className="w-9 h-9 rounded-full border border-[#241E19]/20 flex items-center justify-center text-[#1B1816] hover:bg-[#1B1816] hover:text-[#F4ECE2] transition-colors cursor-pointer"
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
              <path
                d="M4 4L12 12M12 4L4 12"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </div>

        {/* Live Search across Apple Music (30s) or Audius (Full-length) */}
        <form
          onSubmit={handleSearchSubmit}
          className="px-6 py-3 bg-[#FAF4EC] border-b border-[#241E19]/10 space-y-2.5"
        >
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => handleSwitchSearchMode('itunes')}
              className={`px-3 py-1 rounded-full text-[11.5px] font-semibold transition cursor-pointer ${
                searchMode === 'itunes'
                  ? 'bg-[#181715] text-white'
                  : 'bg-[#E9DFD3] text-[#4C453E] hover:bg-[#DDD1C2]'
              }`}
            >
              Apple Music (30с)
            </button>
            <button
              type="button"
              onClick={() => handleSwitchSearchMode('audius')}
              className={`px-3 py-1 rounded-full text-[11.5px] font-semibold transition cursor-pointer ${
                searchMode === 'audius'
                  ? 'bg-[#F05B0E] text-white'
                  : 'bg-[#E9DFD3] text-[#4C453E] hover:bg-[#DDD1C2]'
              }`}
            >
              Audius (полные треки)
            </button>
          </div>

          <div className="flex items-center gap-2">
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                searchMode === 'itunes'
                  ? 'Альбом или артист (Nirvana, Кино, Gorillaz...)'
                  : 'Полный трек в Audius (lofi, techno, synthwave...)'
              }
              className="flex-1 px-3.5 py-2 rounded-full bg-white border border-[#241E19]/15 text-[13px] text-[#181512] placeholder:text-[#8E847A] focus:outline-none focus:border-[#F05B0E]"
            />
            <button
              type="submit"
              disabled={isSearching}
              className="px-4 py-2 rounded-full bg-[#F05B0E] text-white text-[12.5px] font-semibold hover:brightness-105 disabled:opacity-50 transition cursor-pointer shrink-0"
            >
              {isSearching ? 'Поиск…' : 'Найти'}
            </button>
          </div>

          <p className="text-[11px] leading-snug text-[#6E655D]">
            {searchMode === 'itunes'
              ? 'Коммерческие релизы из Apple Music по лицензии отдаются как 30-сек превью. Для полных треков выберите Audius или загрузите свой MP3.'
              : 'Открытый каталог Audius — реальные полные треки целиком (без ограничения 30 секунд).'}
          </p>

          {searchError && <p className="text-[12px] text-[#B83B0A]">{searchError}</p>}

          {itunesResults.length > 0 && (
            <div className="mt-2 max-h-56 overflow-y-auto space-y-1.5 pr-1">
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[#7A7066] mb-1">
                <span>Альбомы Apple Music</span>
                <button
                  type="button"
                  onClick={() => setItunesResults([])}
                  className="text-[#F05B0E] hover:underline cursor-pointer"
                >
                  Скрыть
                </button>
              </div>
              {itunesResults.map((cand) => {
                const isLoading = loadingCollectionId === cand.collectionId;
                return (
                  <button
                    key={cand.collectionId}
                    type="button"
                    disabled={isLoading}
                    onClick={() => void handlePickItunesResult(cand)}
                    className="w-full flex items-center gap-3 p-2 rounded-xl bg-white hover:bg-[#FFF6EF] border border-[#241E19]/10 transition text-left cursor-pointer disabled:opacity-60"
                  >
                    {cand.coverUrl ? (
                      <img
                        src={cand.coverUrl}
                        alt={cand.title}
                        className="w-11 h-11 rounded-md object-cover shrink-0 shadow-sm"
                      />
                    ) : (
                      <div className="w-11 h-11 rounded-md bg-[#2A2623] shrink-0" />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="text-[13px] font-bold text-[#181512] truncate">
                        {cand.title}
                      </div>
                      <div className="text-[11.5px] text-[#645C54] truncate">
                        {cand.artist} · {cand.year}
                      </div>
                    </div>
                    <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-[#181715] text-white shrink-0">
                      {isLoading ? 'Загрузка…' : 'Поставить'}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {audiusResults.length > 0 && (
            <div className="mt-2 max-h-56 overflow-y-auto space-y-1.5 pr-1">
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[#7A7066] mb-1">
                <span>Полные треки (Audius)</span>
                <button
                  type="button"
                  onClick={() => setAudiusResults([])}
                  className="text-[#F05B0E] hover:underline cursor-pointer"
                >
                  Скрыть
                </button>
              </div>
              {audiusResults.map((tr) => (
                <button
                  key={tr.id}
                  type="button"
                  onClick={() => handlePickAudiusResult(tr)}
                  className="w-full flex items-center gap-3 p-2 rounded-xl bg-white hover:bg-[#FFF6EF] border border-[#241E19]/10 transition text-left cursor-pointer"
                >
                  {tr.coverUrl ? (
                    <img
                      src={tr.coverUrl}
                      alt={tr.title}
                      className="w-11 h-11 rounded-md object-cover shrink-0 shadow-sm"
                    />
                  ) : (
                    <div className="w-11 h-11 rounded-md bg-[#2A2623] shrink-0" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="text-[13px] font-bold text-[#181512] truncate">{tr.title}</div>
                    <div className="text-[11.5px] text-[#645C54] truncate">
                      {tr.artist} · {formatTime(tr.duration)}
                    </div>
                  </div>
                  <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-[#F05B0E] text-white shrink-0">
                    Слушать
                  </span>
                </button>
              ))}
            </div>
          )}
        </form>

        {/* Audio preference + Add Vinyl Bar */}
        <div className="px-6 py-3 bg-[#EAE0D4]/65 border-b border-[#241E19]/10 flex items-center justify-between gap-3">
          <label className="flex items-center gap-2.5 text-[13px] font-medium text-[#2B2621] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={vinylCrackleEnabled}
              onChange={onToggleCrackle}
              className="accent-[#F05B0E] w-4 h-4 rounded cursor-pointer"
            />
            <span>Тёплый треск винила</span>
          </label>

          <button
            type="button"
            onClick={() => setShowAddForm((v) => !v)}
            className="text-[12px] font-semibold px-3 py-1.5 rounded-full bg-[#181715] text-[#FBF7F2] hover:bg-[#F05B0E] transition-colors cursor-pointer"
          >
            {showAddForm ? 'Отмена' : '+ Загрузить MP3 / WAV'}
          </button>
        </div>

        {/* Custom Album Uploader */}
        {showAddForm && (
          <form
            onSubmit={handleCreateCustomAlbum}
            className="px-6 py-4 bg-[#FAF4EC] border-b border-[#241E19]/12 space-y-3"
          >
            <div className="text-[13px] font-bold text-[#181512]">
              Записать свою пластинку (полные треки с диска)
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <input
                type="text"
                placeholder="Название альбома"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="px-3 py-2 rounded-lg bg-white border border-[#241E19]/15 text-[13px] text-[#181512] focus:outline-none focus:border-[#F05B0E]"
              />
              <input
                type="text"
                placeholder="Исполнитель"
                value={artist}
                onChange={(e) => setArtist(e.target.value)}
                className="px-3 py-2 rounded-lg bg-white border border-[#241E19]/15 text-[13px] text-[#181512] focus:outline-none focus:border-[#F05B0E]"
              />
            </div>

            <div className="flex items-center justify-between gap-3">
              <input
                type="number"
                placeholder="Год"
                value={year}
                onChange={(e) => setYear(e.target.value)}
                className="w-24 px-3 py-1.5 rounded-lg bg-white border border-[#241E19]/15 text-[13px] text-[#181512]"
              />
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] text-[#645C54] mr-1">Яблоко:</span>
                {LABEL_SWATCHES.map((swatch) => (
                  <button
                    key={swatch}
                    type="button"
                    onClick={() => setLabelColor(swatch)}
                    className={`w-5 h-5 rounded-full border-2 cursor-pointer ${
                      labelColor === swatch ? 'border-[#181512] scale-110' : 'border-transparent'
                    }`}
                    style={{ backgroundColor: swatch }}
                    aria-label={`Цвет этикетки ${swatch}`}
                  />
                ))}
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <label className="flex-1 text-center text-[12px] font-semibold px-3 py-2 rounded-lg border border-dashed border-[#F05B0E] bg-[#F05B0E]/8 text-[#C44200] hover:bg-[#F05B0E]/15 cursor-pointer">
                Выбрать аудиофайлы ({pendingTracks.length})
                <input
                  type="file"
                  accept="audio/*"
                  multiple
                  onChange={(e) => handleAudioFiles(e.target.files)}
                  className="hidden"
                />
              </label>

              <label className="text-center text-[12px] font-medium px-3 py-2 rounded-lg border border-[#241E19]/20 bg-white text-[#2B2621] hover:border-[#241E19]/40 cursor-pointer">
                {coverUrl ? 'Обложка ✓' : 'Обложка'}
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => handleCoverFile(e.target.files)}
                  className="hidden"
                />
              </label>
            </div>

            {pendingTracks.length > 0 && (
              <div className="max-h-24 overflow-y-auto text-[12px] text-[#4C453E] space-y-1 bg-white/70 rounded-lg p-2">
                {pendingTracks.map((t, i) => (
                  <div key={t.id} className="flex justify-between">
                    <span className="truncate">
                      {i + 1}. {t.title}
                    </span>
                    <span className="tabular-nums text-[#7C736A] ml-2">
                      {formatTime(t.duration)}
                    </span>
                  </div>
                ))}
              </div>
            )}

            <button
              type="submit"
              disabled={pendingTracks.length === 0}
              className="w-full py-2 rounded-lg bg-[#F05B0E] text-white font-semibold text-[13px] disabled:opacity-45 hover:brightness-105 transition cursor-pointer disabled:cursor-not-allowed"
            >
              Поставить на полку
            </button>
          </form>
        )}

        {/* Album List */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {albums.map((album) => {
            const isSelected = album.id === selectedAlbumId;
            return (
              <div
                key={album.id}
                className={`rounded-2xl p-4 transition-all border ${
                  isSelected
                    ? 'bg-[#FAF5EF] border-[#F05B0E]/60 shadow-[0_10px_24px_rgba(38,24,12,0.1)]'
                    : 'bg-[#EBE1D6]/65 border-[#241E19]/10 hover:bg-[#F5EEE6]'
                }`}
              >
                <div
                  onClick={() => onSelectAlbum(album.id, 0, 'A')}
                  className="flex items-center gap-4 cursor-pointer"
                >
                  {/* Mini Sleeve + Peeking Vinyl */}
                  <div className="relative w-20 h-20 shrink-0">
                    <div
                      className="absolute right-[-12px] top-1 w-[70px] h-[70px] rounded-full bg-[#141413] flex items-center justify-center shadow-md"
                      style={{
                        background: 'radial-gradient(circle, #181817 45%, #0D0D0C 100%)',
                      }}
                    >
                      <div
                        className="w-7 h-7 rounded-full flex items-center justify-center"
                        style={{ backgroundColor: album.labelColor }}
                      >
                        <div className="w-1.5 h-1.5 rounded-full bg-[#FAF5EF]" />
                      </div>
                    </div>
                    <div className="relative z-10 w-20 h-20 rounded-[4px] overflow-hidden shadow-md">
                      <AlbumArtwork album={album} />
                    </div>
                  </div>

                  <div className="min-w-0 flex-1 pl-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#786F66] truncate">
                        {album.genre}
                      </span>
                      {isSelected && (
                        <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#F05B0E] text-white shrink-0">
                          На столе
                        </span>
                      )}
                    </div>
                    <h3 className="text-[17px] font-extrabold text-[#181512] truncate mt-0.5">
                      {album.title}
                    </h3>
                    <p className="text-[13px] font-medium text-[#554E47] truncate">
                      {album.artist} · {album.year}
                    </p>
                  </div>
                </div>

                {/* Side A Tracklist */}
                <div className="mt-3 pt-2.5 border-t border-[#241E19]/10 space-y-1">
                  {album.sideBTracks && album.sideBTracks.length > 0 && (
                    <div className="px-2.5 pb-0.5 text-[10.5px] font-bold uppercase tracking-[0.14em] text-[#7C7268]">
                      Сторона A
                    </div>
                  )}
                  {album.tracks.map((tr, tIdx) => renderTrackButton(album.id, tr, tIdx, 'A'))}
                </div>

                {/* Side B Tracklist (e.g., I Wanna Be Yours on AM!) */}
                {album.sideBTracks && album.sideBTracks.length > 0 && (
                  <div className="mt-2.5 pt-2.5 border-t border-[#241E19]/10 space-y-1">
                    <div className="px-2.5 pb-0.5 text-[10.5px] font-bold uppercase tracking-[0.14em] text-[#7C7268]">
                      Сторона B
                    </div>
                    {album.sideBTracks.map((tr, tIdx) =>
                      renderTrackButton(album.id, tr, tIdx, 'B')
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </aside>
    </div>
  );
};
