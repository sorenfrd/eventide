#!/bin/bash
cd ~/Desktop/eventide

node << 'NODESCRIPT'
const fs = require('fs');
const file = 'src/app/page.jsx';
let code = fs.readFileSync(file, 'utf8');

// Fix the duplicate EVENT SWITCHER line with stray code
code = code.replace(
  `// ═══ EVENT SWITCHER COMPONENT ═══  </div>;\n}\n\n// ═══ EVENT SWITCHER COMPONENT ═══`,
  `// ═══ EVENT SWITCHER COMPONENT ═══`
);

fs.writeFileSync(file, code, 'utf8');
console.log('✅ Fixed duplicate comment/code at line 1243');
NODESCRIPT

echo "Now deploy:"
echo "  git add . && git commit -m 'Fix build error' && git push"
