export interface VisualCueSceneInput {
  visualAction: string;
  spokenWords: number;
}

export interface VisualOverVerbalReport {
  visualFirstCount: number;
  totalScenes: number;
  visualFirstPct: number;
  strongVisualStorytelling: boolean;
  recommendation: string;
}

export interface CharacterDepthReport {
  surfaceTraitCount: number;
  pressureChoiceCount: number;
  hasTrueCharacterDepth: boolean;
  recommendation: string;
}

export interface SequenceClimaxHierarchyReport {
  peakIndex: number;
  finalIsPeak: boolean;
  isAscending: boolean;
  recommendation: string;
}

export interface SettingPressureReport {
  activePressure: boolean;
  constraintCount: number;
  score: number; // 0..100
  recommendation: string;
}

export interface EndingResonanceReport {
  resonant: boolean;
  resonanceScore: number; // 0..100
  recommendation: string;
}

// 36. Tell the story visually first — use narration to counterpoint, not duplicate, the image
export function scoreVisualOverVerbalCues(scenes: VisualCueSceneInput[]): VisualOverVerbalReport {
  const list = scenes || [];
  const totalScenes = list.length;
  if (totalScenes === 0) {
    return {
      visualFirstCount: 0,
      totalScenes: 0,
      visualFirstPct: 0,
      strongVisualStorytelling: false,
      recommendation: 'Add scenes with visual actions to score visual storytelling.',
    };
  }
  const visualFirstCount = list.filter(
    (s) => (s.visualAction || '').trim().length >= 8 && Math.max(0, s.spokenWords) <= 18,
  ).length;
  const visualFirstPct = Math.round((visualFirstCount / totalScenes) * 100);
  const strongVisualStorytelling = visualFirstPct >= 60;

  return {
    visualFirstCount,
    totalScenes,
    visualFirstPct,
    strongVisualStorytelling,
    recommendation: strongVisualStorytelling
      ? 'Strong visual-first storytelling — images carry the weight.'
      : 'Trim wordy voiceover lines and let concrete visual actions carry more beats.',
  };
}

// 37. Distinguish surface characterization from true character revealed under pressure
export function splitCharacterizationVsTrueCharacter(input: {
  surfaceTraits: string[];
  pressureChoices: string[];
}): CharacterDepthReport {
  const surfaceTraitCount = (input.surfaceTraits || []).filter((t) => (t || '').trim().length > 0).length;
  const pressureChoiceCount = (input.pressureChoices || []).filter((c) => (c || '').trim().length > 0).length;
  const hasTrueCharacterDepth = pressureChoiceCount >= 1 && pressureChoiceCount >= Math.ceil(surfaceTraitCount / 3);

  return {
    surfaceTraitCount,
    pressureChoiceCount,
    hasTrueCharacterDepth,
    recommendation: hasTrueCharacterDepth
      ? 'True character emerges through pressure-tested choices.'
      : 'Move beyond surface labels — show a decisive choice under real stakes.',
  };
}

// 38. Build a hierarchy of sequence climaxes so the final climax tops everything before it
export function auditSequenceClimaxHierarchy(climaxScores: number[]): SequenceClimaxHierarchyReport {
  const scores = (climaxScores || []).map((n) => Math.max(0, Math.min(10, n)));
  if (scores.length === 0) {
    return {
      peakIndex: -1,
      finalIsPeak: false,
      isAscending: false,
      recommendation: 'Add sequence climax intensities (0..10) to audit hierarchy.',
    };
  }
  let peakIndex = 0;
  let maxVal = scores[0];
  let isAscending = true;
  for (let i = 1; i < scores.length; i++) {
    if (scores[i] < scores[i - 1]) isAscending = false;
    if (scores[i] >= maxVal) {
      maxVal = scores[i];
      peakIndex = i;
    }
  }
  const finalIsPeak = peakIndex === scores.length - 1;
  return {
    peakIndex,
    finalIsPeak,
    isAscending,
    recommendation: finalIsPeak
      ? 'Sequence climaxes build cleanly to the highest peak at the end.'
      : 'Story peaks too early — elevate the final climax above earlier sequence highs.',
  };
}

// 39. Treat the setting as an active source of pressure, not passive wallpaper
export function auditSettingAsPressure(input: {
  setting: string;
  constraintsApplied: string[];
}): SettingPressureReport {
  const settingOk = (input.setting || '').trim().length >= 3;
  const constraints = (input.constraintsApplied || []).filter((c) => (c || '').trim().length >= 4);
  const constraintCount = constraints.length;
  const activePressure = settingOk && constraintCount >= 1;
  const score = Math.min(100, (settingOk ? 30 : 0) + constraintCount * 35);

  return {
    activePressure,
    constraintCount,
    score,
    recommendation: activePressure
      ? 'Setting actively shapes and constrains the conflict.'
      : 'Tie market, regulatory, or physical environment constraints directly into the conflict.',
  };
}

// 40. Land the ending with earned emotional resonance that fulfills the story's promise
export function validateEndingEmotionalResonance(input: {
  deliversPromisedEmotion: boolean;
  echoesOpeningImage: boolean;
  earnedByClimax: boolean;
}): EndingResonanceReport {
  const resonanceScore =
    (input.earnedByClimax ? 45 : 0) +
    (input.deliversPromisedEmotion ? 35 : 0) +
    (input.echoesOpeningImage ? 20 : 0);
  const resonant = input.earnedByClimax && input.deliversPromisedEmotion;

  return {
    resonant,
    resonanceScore,
    recommendation: resonant
      ? 'Ending lands with earned emotional resonance.'
      : 'Ensure the final beat pays off the opening promise and flows directly from the climax.',
  };
}
