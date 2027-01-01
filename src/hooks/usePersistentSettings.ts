import { useEffect, useState } from 'react';
import type {
  CustomGradientPreset,
  EffectBookmark,
  LedScene,
  RGB,
  ScheduleItem,
} from '../types';
import {
  loadCompactMode,
  loadHapticsEnabled,
  loadInitialBookmarks,
  loadInitialFavorites,
  loadInitialGradients,
  loadInitialScenes,
  loadInitialSchedules,
  loadKeepAliveActive,
  loadPinnedSceneIds,
  loadPlaylistSceneIds,
  loadSmoothTransitionMs,
  saveAutoOpenLast,
  saveBookmarksToStorage,
  saveCompactMode,
  saveCustomGradientsToStorage,
  saveCustomScenesToStorage,
  saveFavoritesToStorage,
  saveHapticsEnabled,
  saveKeepAliveActive,
  savePinnedSceneIds,
  savePlaylistSceneIds,
  saveSchedulesToStorage,
  saveSmoothTransitionMs,
} from '../utils/storage';

/**
 * Centralizes localStorage-persisted user preferences, scenes, palettes,
 * bookmarks, favorites, and schedules so App.tsx stays focused on orchestration.
 */
export function usePersistentSettings(initialAutoOpenLast: boolean) {
  const [autoOpenLast, setAutoOpenLast] = useState<boolean>(initialAutoOpenLast);
  const [compactMode, setCompactMode] = useState<boolean>(loadCompactMode);
  const [hapticsEnabled, setHapticsEnabled] = useState<boolean>(loadHapticsEnabled);
  const [keepAliveActive, setKeepAliveActive] = useState<boolean>(loadKeepAliveActive);
  const [scenes, setScenes] = useState<LedScene[]>(loadInitialScenes);
  const [pinnedSceneIds, setPinnedSceneIds] = useState<string[]>(loadPinnedSceneIds);
  const [schedules, setSchedules] = useState<ScheduleItem[]>(loadInitialSchedules);
  const [favoriteColors, setFavoriteColors] = useState<RGB[]>(loadInitialFavorites);
  const [effectBookmarks, setEffectBookmarks] = useState<EffectBookmark[]>(loadInitialBookmarks);
  const [customGradients, setCustomGradients] = useState<CustomGradientPreset[]>(loadInitialGradients);
  const [smoothTransitionMs, setSmoothTransitionMs] = useState<number>(loadSmoothTransitionMs);
  const [playlistSceneIds, setPlaylistSceneIds] = useState<string[]>(loadPlaylistSceneIds);

  useEffect(() => saveCustomScenesToStorage(scenes), [scenes]);
  useEffect(() => savePinnedSceneIds(pinnedSceneIds), [pinnedSceneIds]);
  useEffect(() => saveAutoOpenLast(autoOpenLast), [autoOpenLast]);
  useEffect(() => saveCompactMode(compactMode), [compactMode]);
  useEffect(() => saveHapticsEnabled(hapticsEnabled), [hapticsEnabled]);
  useEffect(() => saveKeepAliveActive(keepAliveActive), [keepAliveActive]);
  useEffect(() => saveSchedulesToStorage(schedules), [schedules]);
  useEffect(() => saveFavoritesToStorage(favoriteColors), [favoriteColors]);
  useEffect(() => saveBookmarksToStorage(effectBookmarks), [effectBookmarks]);
  useEffect(() => saveCustomGradientsToStorage(customGradients), [customGradients]);
  useEffect(() => saveSmoothTransitionMs(smoothTransitionMs), [smoothTransitionMs]);
  useEffect(() => savePlaylistSceneIds(playlistSceneIds), [playlistSceneIds]);

  return {
    autoOpenLast,
    setAutoOpenLast,
    compactMode,
    setCompactMode,
    hapticsEnabled,
    setHapticsEnabled,
    keepAliveActive,
    setKeepAliveActive,
    scenes,
    setScenes,
    pinnedSceneIds,
    setPinnedSceneIds,
    schedules,
    setSchedules,
    favoriteColors,
    setFavoriteColors,
    effectBookmarks,
    setEffectBookmarks,
    customGradients,
    setCustomGradients,
    smoothTransitionMs,
    setSmoothTransitionMs,
    playlistSceneIds,
    setPlaylistSceneIds,
  };
}
