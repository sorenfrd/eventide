#!/bin/bash
set -e
cd ~/Desktop/eventide
echo "🔧 Fixing build error..."

node << 'ENDSCRIPT'
const fs = require('fs');
const f = 'src/app/page.jsx';
let c = fs.readFileSync(f, 'utf8');

// Fix: wrap the const statements in an IIFE
c = c.replace(
  "{const regCount=attendees.filter(a=>(a.signups||[]).includes(s.id)).length;const isFull=s.capacity>0&&regCount>=s.capacity;return <div",
  "{(()=>{const regCount=attendees.filter(a=>(a.signups||[]).includes(s.id)).length;const isFull=s.capacity>0&&regCount>=s.capacity;return <div"
);

// Close the IIFE
c = c.replace(
  `>{isSignedUp?'✓ Registered':isFull?'Full':'Sign Up'}</button></div>}`,
  `>{isSignedUp?'✓ Registered':isFull?'Full':'Sign Up'}</button></div>})()}`
);

fs.writeFileSync(f, c, 'utf8');
const ob=(c.match(/{/g)||[]).length,cb=(c.match(/}/g)||[]).length;
console.log('Braces: '+ob+'/'+cb+' diff='+(ob-cb));
console.log(ob===cb ? '✅ Fixed' : '⚠️ Brace mismatch');
ENDSCRIPT

echo "Deploy:"
echo "  git add . && git commit -m 'Fix build error' && git push"
