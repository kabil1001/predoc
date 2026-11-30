import { speak } from "../services/audio";
import { NATIVE_NAMES, type Lang } from "../services/prompts";
import { SpeakerIcon } from "./icons";

export function LanguageTile({ lang, highlighted, onPick }: { lang: Lang; highlighted?: boolean; onPick: () => void }) {
  return (
    <div className={`lang-tile ${highlighted ? "highlighted" : ""}`}>
      <button className="lang-name" lang={lang} onClick={onPick} data-testid={`lang-${lang}`}>
        {NATIVE_NAMES[lang]}
      </button>
      <button
        className="lang-say"
        aria-label={`Say ${NATIVE_NAMES[lang]}`}
        onClick={() => void speak({ lang, text: NATIVE_NAMES[lang] })}
      >
        <SpeakerIcon size={18} />
      </button>
    </div>
  );
}
