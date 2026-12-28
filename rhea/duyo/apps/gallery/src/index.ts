import { start } from '#kit';
import { mediaPack } from '#kit/media/index.js';
import './gallery.css';

import { galleryPack } from './crop.js';
import './views/App.js';

if (import.meta.env.DEV) await (await import('./pretend.js')).pretendPhotos();
start({ kind: 'Gallery.App', picking: location.hash === '#pick' }, mediaPack, galleryPack);
