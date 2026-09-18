const sample = `Next week, local school children will show off their singing skills at the Maple County Fair. School choirs and glee clubs from Riverdale, Oakton and Lakeview will perform. Afterwards, viewers will vote for the best performance. The winning singers will receive a trip to Chicago, where they'll compete in the state championships. Good luck to all!`;

let voices = [];
let sentences = [];
let guides = [];
let current = 0;
const sentenceRecordings = new Map();
let recordPanelOpen = false;

let sentenceRecorder = null;
let sentenceRecordStream = null;
let sentenceRecordChunks = [];
let sentenceRecordIndex = -1;
let activeMode = "free";

let originalAudioUrl = "";
let aiObjectUrl = "";
let currentOriginalBlob = null;
let currentOriginalName = "";
let currentOriginalPlaybackRate = 1;

let lastWholeAiBlob = null;
let lastWholeAiText = "";
let lastGeneratedAiBlob = null;
let lastGeneratedAiText = "";
let lastGeneratedAiLibraryId = "";
let practiceAudioType = "";

let segmentTimer = null;
let shadowToken = 0;
let aiRetryTimer = null;
let aiCooldownUntil = 0;
let aiAbortController = null;
let aiAdminPassword = (() => {
  try {
    return sessionStorage.getItem("kiwiAiAdminPassword") || "";
  } catch {
    return "";
  }
})();
let aiUnlimitedMode = Boolean(aiAdminPassword);
let segments = [];

const aiCache = new Map();
const audioDatabaseName = "kiwiEnglishAudioV1";
const audioStoreName = "generatedAudio";
const savedKeyName = "toeicCoachGeminiKeyV1";
const recordingDatabaseName = "kiwiEnglishRecordingsV1";
const recordingStoreName = "practiceRecordings";
const audioLibraryDatabaseName = "kiwiEnglishAudioLibraryV1";
const audioLibraryStoreName = "audioItems";
let mySpaceRecordingUrls = [];
let mySpaceLibraryUrls = [];
let audioEditorItem = null;
let audioEditorUrl = "";
let audioEditorPreviewTimer = null;

const stopWords = new Set(`
  a an the and or but so yet for nor of to in on at by from with
  as into onto over under is am are was were be been being do does
  did have has had will would shall should can could may might must
  this that these those it its they them their we our you your he
  his she her i my me who whom whose where when why how than then
  if since while during about after before all any some many much
  more most very also just not no
`.trim().split(/\s+/));

function escapeHtml(value) {
  return String(value ?? "").replace(
    /[&<>'"]/g,
    character => ({
      "&":"&amp;",
      "<":"&lt;",
      ">":"&gt;",
      "'":"&#39;",
      '"':"&quot;"
    })[character]
  );
}

