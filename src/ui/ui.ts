import type { PlayerProfile } from '../profile/profile';
import { createDossier, encodeProfile } from '../profile/profile';

const screen = document.querySelector<HTMLElement>('#screen')!;

export function showStartScreen(
  onStart: () => void,
  profile: PlayerProfile,
  imported: boolean,
): void {
  const night = profile.nightsPlayed + 1;
  screen.classList.remove('hidden');
  screen.innerHTML = `
    <div class="panel intro">
      <p class="eyebrow">Ночь учится</p>
      <h1>HOLLOW</h1>
      <p class="lede">${imported ? 'Тебя уже изучили. Существо знает чужие привычки.' : 'Старый дом. Одна ночь. Не дай ему запомнить тебя.'}</p>
      <p class="small-copy">Ночь ${night} · ${night === 1 ? 'Оно наблюдает.' : night === 2 ? 'Оно подражает.' : 'Оно подменяет.'}</p>
      <button id="start-game" class="primary-button">Войти в дом</button>
      <p class="fineprint">Звук включится после старта. Микрофон — только по твоему запросу.</p>
    </div>`;
  screen.querySelector('#start-game')!.addEventListener('click', onStart);
}

export function showEnding(
  outcome: 'dawn' | 'death',
  profile: PlayerProfile,
  seconds: number,
  callbacks: { next: () => void; restart: () => void; share: () => void },
): void {
  const facts = createDossier(profile);
  screen.classList.remove('hidden');
  screen.innerHTML = `
    <div class="panel dossier">
      <p class="eyebrow">${outcome === 'dawn' ? '06:00 · РАССВЕТ' : 'ОН НАШЁЛ ТЕБЯ'}</p>
      <h2>${outcome === 'dawn' ? 'Ты пережил ночь.' : 'Дом запомнил.'}</h2>
      <p class="small-copy">${formatDuration(seconds)} в доме</p>
      <div class="divider"></div>
      <p class="eyebrow">ДОСЬЕ · ЧТО ОН УЗНАЛ</p>
      <ol class="facts">${facts.map((fact) => `<li>${fact}</li>`).join('')}</ol>
      <div class="button-stack">
        <button id="next-night" class="primary-button">${outcome === 'dawn' ? 'Следующая ночь' : 'Попробовать снова'}</button>
        <button id="share-profile" class="secondary-button">Отправить Hollow другу</button>
        <button id="return-title" class="text-button">В начало</button>
      </div>
    </div>`;
  screen.querySelector('#next-night')!.addEventListener('click', outcome === 'dawn' ? callbacks.next : callbacks.restart);
  screen.querySelector('#return-title')!.addEventListener('click', callbacks.restart);
  screen.querySelector('#share-profile')!.addEventListener('click', callbacks.share);
}

export function shareUrl(profile: PlayerProfile): string {
  const url = new URL(location.href);
  url.hash = `invite=${encodeProfile(profile)}`;
  return url.toString();
}

export function showShareNotice(message: string): void {
  const hint = document.querySelector<HTMLElement>('#hint');
  if (!hint) return;
  hint.textContent = message;
  window.setTimeout(() => {
    if (hint.textContent === message) hint.textContent = '';
  }, 2600);
}

export function formatDuration(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const remaining = Math.floor(seconds % 60).toString().padStart(2, '0');
  return `${minutes}:${remaining}`;
}
