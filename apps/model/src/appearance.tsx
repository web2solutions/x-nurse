import Appearance from '@x-nurse/ui/appearance-native';
import '@x-nurse/ui/appearance.css';

const appearanceHost = document.getElementById('appearance');
if (appearanceHost) new Appearance(document).mount(appearanceHost);
