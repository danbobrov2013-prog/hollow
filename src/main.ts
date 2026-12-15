import './style.css';
import { HollowGame } from './game';

const canvas = document.querySelector<HTMLCanvasElement>('#game-canvas');
if (!canvas) throw new Error('Не найден игровой canvas.');
const game = new HollowGame(canvas);

document.querySelector('#mic')?.addEventListener('click', () => void game.toggleRecording());
window.addEventListener('pagehide', () => game.dispose(), { once: true });

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`);
  });
}
