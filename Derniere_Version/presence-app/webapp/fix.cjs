const fs = require('fs');
const content = fs.readFileSync('src/components/EventDetailModal.tsx', 'utf8');
const babel = require('@babel/core');
try {
  babel.transformSync(content, { presets: ['@babel/preset-react', '@babel/preset-typescript'] });
  console.log("No syntax errors!");
} catch (e) {
  console.log("Error:", e.message);
}
