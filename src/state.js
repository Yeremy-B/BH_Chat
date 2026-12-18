import { DEFAULT_SETTINGS } from './storage.js';

export const state = {
  messages: [],
  settings: { ...DEFAULT_SETTINGS },
  isDictating: false,
  speakingMessageId: null,
  ttsStatus: 'idle',
  interimTranscript: '',
  voices: [],
  phrases: [],
  editingPhrases: false,
  query: '',
  sheetMessageId: null,
  stageText: ''
};

export const el = {};

const IDS = [
  'chatThread', 'composerForm', 'composerTextarea', 'mainBtn', 'statusLine',
  'settingsBtn', 'settingsPanel', 'settingsCloseBtn', 'voiceSelect', 'rateInput', 'rateOut',
  'pitchInput', 'pitchOut', 'testVoiceBtn', 'dictationLangSelect', 'vibrateInput',
  'clearChatBtn', 'emptyState', 'exportBtn', 'quickPhrases', 'appVersion', 'panelStatus',
  'searchBtn', 'searchBar', 'searchInput', 'searchCount', 'searchCloseBtn',
  'msgSheet', 'msgSheetTitle', 'msgPreview', 'msgActions', 'editBox', 'editInput', 'editSaveBtn', 'editCancelBtn',
  'stage', 'stageBody', 'stageText', 'stageFlipBtn', 'stageSpeakBtn', 'stageCloseBtn'
];

export function initElements() {
  IDS.forEach((id) => {
    el[id] = document.getElementById(id);
  });
}
