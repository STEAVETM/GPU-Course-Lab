// Keep the browser and command-line registration order identical.
const lanes=require('./active-lanes');
module.exports={...require('./calc-rag'),...lanes};
