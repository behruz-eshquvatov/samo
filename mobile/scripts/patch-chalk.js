const fs = require('fs');
const path = require('path');

const chalkPath = path.resolve(__dirname, '../node_modules/chalk/source/index.js');
if (fs.existsSync(chalkPath)) {
  let content = fs.readFileSync(chalkPath, 'utf8');
  if (content.includes('chalk.template.constructor = () => {')) {
    content = content.replace(
      /chalk\.template\.constructor\s*=\s*\(\)\s*=>\s*\{[\s\S]*?\};/,
      'chalk.template.constructor = ChalkClass;'
    );
    fs.writeFileSync(chalkPath, content, 'utf8');
  }
}
