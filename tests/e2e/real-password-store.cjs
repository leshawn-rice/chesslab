// Loaded by launch.ts on Linux. Playwright tells an app that is started from its source to keep passwords unprotected, which ChessLab refuses.
// Without that switch, the app finds the password store of the system, as it does for people.
require('electron').app.commandLine.removeSwitch('password-store')
