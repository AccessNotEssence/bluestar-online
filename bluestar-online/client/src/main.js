import './styles/prometheus.css';
import AuthScene from './scenes/AuthScene.js';
import StarshipBridge3D from './scenes/StarshipBridge3D.js';

const gameContainer = document.getElementById('game-container');
let activeController = null;

function showAuthTerminal() {
  if (activeController) {
    activeController.dispose();
    activeController = null;
  }

  const auth = new AuthScene({
    container: gameContainer,
    onComplete: (userProfile) => {
      enterBridge3D(userProfile);
    }
  });
  activeController = auth;
  auth.mount();
}

function enterBridge3D(userProfile) {
  if (activeController) {
    activeController.dispose();
    activeController = null;
  }

  const bridge = new StarshipBridge3D({
    container: gameContainer,
    userProfile,
    onReturnToAuth: () => {
      showAuthTerminal();
    }
  });
  activeController = bridge;
  bridge.mount();
}

showAuthTerminal();
