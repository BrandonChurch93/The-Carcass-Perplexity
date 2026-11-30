// An identified, short-lived Windows process for command-line and cutoff tests only.
console.log('desktop-gate: nodePid=' + process.pid);
console.log(JSON.stringify({ cwd: process.cwd(), argv: process.argv.slice(2) }));
setTimeout(() => {}, 150000);
