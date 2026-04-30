const particleCanvas = document.getElementById('particleCanvas');
const graphCanvas = document.getElementById('graphCanvas');
const pctx = particleCanvas.getContext('2d');
const gctx = graphCanvas.getContext('2d');
const tooltip = document.getElementById('tooltip');

let particles = [];
let history = [];
let running = false;
let simTime = 0;
let lastUpdate = 0;
let graphHoverTime = null;

const state = {
  halfLife: 5,
  dt: 1,
  particleCount: 200,
  speed: 'realtime', // 'slow', 'realtime', 'fast'
  graphMode: 'decay', // 'decay' or 'histogram'
  binWidth: 2, // Time width of each histogram bin
  logScale: false, // Use logarithmic scale for decay graph
  runningTrials: false,
  trialData: null, // Stores averaged data from multiple trials
  cancelTrials: false // Flag to cancel running trials
};

function resizeCanvases(){
  particleCanvas.width = particleCanvas.clientWidth;
  particleCanvas.height = particleCanvas.clientHeight;
  graphCanvas.width = graphCanvas.clientWidth;
  graphCanvas.height = graphCanvas.clientHeight;
  render();
}
window.addEventListener('resize', resizeCanvases);

function initParticles(){
  particles = [];
  const cols = Math.ceil(Math.sqrt(state.particleCount));
  const spacing = Math.min(particleCanvas.width, particleCanvas.height) / (cols+1);
  for(let i=0;i<state.particleCount;i++){
    const col = i % cols;
    const row = Math.floor(i / cols);
    particles.push({
      id:i,
      x: spacing + col*spacing,
      y: spacing + row*spacing,
      r: Math.max(8, spacing*0.35),
      decayed:false,
      decayTime:null,
      rolls:[],
      lastRoll:null,
      pulse:0
    });
  }
  simTime = 0;
  history = [{time:0, remaining:particles.length}];
}

function decayProbability(){
  return 1 - Math.pow(0.5, state.dt / state.halfLife);
}

function runSingleTrial(){
  // Run a complete simulation quickly and return the history
  const tempParticles = [];
  for(let i=0; i<state.particleCount; i++){
    tempParticles.push({
      id: i,
      decayed: false,
      decayTime: null
    });
  }
  
  const trialHistory = [{time: 0, remaining: tempParticles.length}];
  let time = 0;
  const p = decayProbability();
  
  // Run until all particles decay or reasonable time limit
  const maxSteps = state.halfLife * 10 / state.dt;
  for(let step = 0; step < maxSteps; step++){
    time += state.dt;
    let remaining = 0;
    
    tempParticles.forEach(part => {
      if(!part.decayed){
        const roll = Math.random();
        if(roll < p){
          part.decayed = true;
          part.decayTime = time;
        } else {
          remaining++;
        }
      }
    });
    
    trialHistory.push({time, remaining});
    
    if(remaining === 0) break;
  }
  
  return trialHistory;
}

function stepSimulation(){
  simTime += state.dt;
  const p = decayProbability();
  let remaining = 0;
  particles.forEach(part=>{
    if(!part.decayed){
      const roll = Math.random();
      part.lastRoll = roll;
      part.rolls.push(roll);
      if(roll < p){
        part.decayed = true;
        part.decayTime = simTime;
        part.pulse = 10;
      } else remaining++;
    }
  });
  history.push({time:simTime, remaining});
  
  // Auto-stop when all particles have decayed
  if(remaining === 0 && running){
    running = false;
    document.getElementById('playBtn').textContent = 'Play';
  }
  
  render();
}

function drawParticles(){
  pctx.clearRect(0,0,particleCanvas.width,particleCanvas.height);
  particles.forEach(part=>{
    let r = part.r;
    if(part.pulse>0){ r += part.pulse*0.4; part.pulse--; }
    
    // Determine color based on graph hover
    let fillColor;
    let glowColor = null;
    if(graphHoverTime !== null){
      if(part.decayed && part.decayTime <= graphHoverTime){
        fillColor = '#ff6b35'; // Already decayed at hover time
        glowColor = 'rgba(255, 107, 53, 0.5)';
      } else if(!part.decayed || part.decayTime > graphHoverTime){
        fillColor = '#3aa0ff'; // Still alive at hover time
        glowColor = 'rgba(58, 160, 255, 0.5)';
      }
    } else {
      fillColor = part.decayed ? '#ff6b35' : '#3aa0ff';
    }
    
    // Draw glow if hovering graph
    if(glowColor){
      pctx.beginPath();
      pctx.arc(part.x, part.y, r + 4, 0, Math.PI*2);
      pctx.fillStyle = glowColor;
      pctx.fill();
    }
    
    pctx.beginPath();
    pctx.arc(part.x, part.y, r, 0, Math.PI*2);
    pctx.fillStyle = fillColor;
    pctx.fill();
    
    if(document.getElementById('showRolls').checked && part.lastRoll!==null && part.r>12){
      pctx.fillStyle = '#fff';
      pctx.font = '10px Arial';
      pctx.textAlign='center';
      pctx.fillText(part.lastRoll.toFixed(2), part.x, part.y+3);
    }
  });
}

function drawDecayCurve(){
const w=graphCanvas.width,h=graphCanvas.height;

// Use trial data if available, otherwise use regular history
const dataSource = state.trialData || history;
if(dataSource.length<2) return;
const maxT = dataSource[dataSource.length-1].time;
const maxN = state.particleCount;
  
// Helper function to convert value to y-coordinate
const valueToY = (value) => {
  if(state.logScale){
    // Log scale: log(value) mapped to y-axis
    // Use log base 10 for clearer visualization
    if(value <= 0) return h-20; // Bottom of graph for zero/negative
    const logValue = Math.log10(value);
    const logMax = Math.log10(maxN);
    const logMin = Math.log10(Math.max(1, 0.5)); // Min value to display (0.5 or 1)
    return h-20 - ((logValue - logMin) / (logMax - logMin)) * (h-40);
  } else {
    // Linear scale
    return h-20 - (value/maxN)*(h-40);
  }
};
  
// Draw actual decay curve (or averaged trial data)
gctx.strokeStyle= state.trialData ? '#ff00ff' : '#00ffcc';
gctx.lineWidth = 2;
gctx.beginPath();
let firstPoint = true;
dataSource.forEach((pt,i)=>{
  if(state.logScale && pt.remaining <= 0) return; // Skip zero values in log scale
  const x = 40 + (pt.time/maxT)*(w-60);
  const y = valueToY(pt.remaining);
  if(firstPoint) { gctx.moveTo(x,y); firstPoint = false; }
  else gctx.lineTo(x,y);
});
gctx.stroke();

// Draw theoretical curve
if(document.getElementById('showTheory').checked){
  gctx.strokeStyle='#ff0';
  gctx.lineWidth = 2;
  gctx.setLineDash([5,5]);
  gctx.beginPath();
  firstPoint = true;
  dataSource.forEach((pt,i)=>{
    const theo = maxN*Math.pow(0.5, pt.time/state.halfLife);
    if(state.logScale && theo <= 0) return; // Skip zero values in log scale
    const x = 40 + (pt.time/maxT)*(w-60);
    const y = valueToY(theo);
    if(firstPoint) { gctx.moveTo(x,y); firstPoint = false; }
    else gctx.lineTo(x,y);
  });
  gctx.stroke();
  gctx.setLineDash([]);
}
  
  // Draw hover line if hovering over graph
  if(graphHoverTime !== null && maxT > 0){
    const hoverX = 40 + (graphHoverTime/maxT)*(w-60);
    gctx.strokeStyle = 'rgba(255, 255, 255, 0.7)';
    gctx.lineWidth = 1;
    gctx.setLineDash([3,3]);
    gctx.beginPath();
    gctx.moveTo(hoverX, 20);
    gctx.lineTo(hoverX, h-20);
    gctx.stroke();
    gctx.setLineDash([]);
  }
  
  // Add legend if showing trial data
  if(state.trialData){
    gctx.textAlign = 'left';
    gctx.font = '11px Arial';
    gctx.fillStyle = '#ff00ff';
    gctx.fillText('? Averaged Data', 50, 35);
    if(document.getElementById('showTheory').checked){
      gctx.fillStyle = '#ff0';
      gctx.fillText('? Theoretical', 50, 50);
    }
  }
}

function drawHistogram(){
  const w=graphCanvas.width,h=graphCanvas.height;
  
  // Collect all decay times
  const decayTimes = particles
    .filter(p => p.decayed && p.decayTime !== null)
    .map(p => p.decayTime);
  
  if(decayTimes.length === 0) return;
  
  // Determine max time for x-axis
  const maxT = simTime > 0 ? simTime : state.halfLife * 5;
  
  // Create bins
  const numBins = Math.ceil(maxT / state.binWidth);
  const bins = new Array(numBins).fill(0);
  
  decayTimes.forEach(t => {
    const binIndex = Math.floor(t / state.binWidth);
    if(binIndex >= 0 && binIndex < numBins){
      bins[binIndex]++;
    }
  });
  
  // Find max bin count for y-axis scaling
  const maxCount = Math.max(...bins, 1);
  
  // Draw bars
  const barWidth = (w - 60) / numBins;
  gctx.fillStyle = '#00ffcc';
  bins.forEach((count, i) => {
    if(count > 0){
      const x = 40 + i * barWidth;
      const barHeight = (count / maxCount) * (h - 40);
      const y = h - 20 - barHeight;
      gctx.fillRect(x, y, barWidth * 0.9, barHeight);
    }
  });
  
  // Draw theoretical exponential distribution
  if(document.getElementById('showTheory').checked){
    const lambda = Math.LN2 / state.halfLife;
    gctx.strokeStyle = '#ff0';
    gctx.lineWidth = 2;
    gctx.setLineDash([5,5]);
    gctx.beginPath();
    
    // Calculate expected counts per bin
    let maxTheo = 0;
    const theoValues = [];
    for(let i = 0; i < numBins; i++){
      const t1 = i * state.binWidth;
      const t2 = (i + 1) * state.binWidth;
      // Probability of decay in this bin: integral of ?e^(-?t) from t1 to t2
      const prob = Math.exp(-lambda * t1) - Math.exp(-lambda * t2);
      const expectedCount = prob * state.particleCount;
      theoValues.push(expectedCount);
      if(expectedCount > maxTheo) maxTheo = expectedCount;
    }
    
    // Scale to match histogram y-axis
    const scale = maxCount / (maxTheo || 1);
    
    theoValues.forEach((val, i) => {
      const x = 40 + (i + 0.5) * barWidth;
      const y = h - 20 - (val * scale / maxCount) * (h - 40);
      if(i === 0) gctx.moveTo(x, y);
      else gctx.lineTo(x, y);
    });
    gctx.stroke();
    gctx.setLineDash([]);
  }
  
  // Draw hover line
  if(graphHoverTime !== null && maxT > 0){
    const hoverX = 40 + (graphHoverTime/maxT)*(w-60);
    gctx.strokeStyle = 'rgba(255, 255, 255, 0.7)';
    gctx.lineWidth = 1;
    gctx.setLineDash([3,3]);
    gctx.beginPath();
    gctx.moveTo(hoverX, 20);
    gctx.lineTo(hoverX, h-20);
    gctx.stroke();
    gctx.setLineDash([]);
  }
}

function drawGraph(){
gctx.clearRect(0,0,graphCanvas.width,graphCanvas.height);
const w=graphCanvas.width,h=graphCanvas.height;
  
// Draw axes
gctx.strokeStyle='#fff';
gctx.lineWidth = 1;
gctx.strokeRect(40,20,w-60,h-40);
  
// Draw title based on mode
gctx.fillStyle = '#fff';
gctx.font = '14px Arial';
gctx.textAlign = 'center';
if(state.graphMode === 'decay'){
  let title = state.logScale ? 'Remaining Particles vs Time (Log Scale)' : 'Remaining Particles vs Time';
  if(state.trialData) title += ' (Averaged)';
  gctx.fillText(title, w/2, 15);
} else {
  gctx.fillText('Decay Time Distribution', w/2, 15);
}
  
  // Draw appropriate graph
  if(state.graphMode === 'decay'){
    drawDecayCurve();
  } else {
    drawHistogram();
  }
  
  // Draw axis labels
  gctx.fillStyle = '#fff';
  gctx.font = '12px Arial';
  
  // X-axis label
  gctx.textAlign = 'center';
  gctx.fillText('Time (s)', w/2, h - 3);
  
  // Y-axis label
  gctx.save();
  gctx.translate(12, h/2);
  gctx.rotate(-Math.PI/2);
  gctx.textAlign = 'center';
  if(state.graphMode === 'decay'){
    gctx.fillText(state.logScale ? 'Remaining Particles (log)' : 'Remaining Particles', 0, 0);
  } else {
    gctx.fillText('Number of Decays', 0, 0);
  }
  gctx.restore();
}

function render(){
  drawParticles();
  drawGraph();
}

function getUpdateInterval(){
  switch(state.speed){
    case 'slow': return 2000; // 2 second updates
    case 'realtime': return state.dt * 1000; // Update at same rate as time step
    case 'fast': return 100; // 0.1 second updates
    default: return 100;
  }
}

function loop(ts){
  if(running && ts-lastUpdate>getUpdateInterval()){
    stepSimulation();
    lastUpdate=ts;
  }
  requestAnimationFrame(loop);
}

document.getElementById('playBtn').onclick=()=>{
  running=!running;
  document.getElementById('playBtn').textContent = running ? 'Pause':'Play';
};
document.getElementById('stepBtn').onclick=stepSimulation;
document.getElementById('resetBtn').onclick=()=>{ 
  // Stop any running trials
  if(state.runningTrials){
    state.cancelTrials = true;
  }
  state.trialData = null;
  initParticles(); 
  render(); 
};

document.getElementById('runTrialsBtn').onclick = async () => {
  // If trials are running, cancel them
  if(state.runningTrials){
    state.cancelTrials = true;
    return;
  }
  
  state.runningTrials = true;
  state.cancelTrials = false;
  const btn = document.getElementById('runTrialsBtn');
  const progress = document.getElementById('trialProgress');
  const countSpan = document.getElementById('trialCount');
  
  btn.textContent = 'Stop Trials';
  btn.style.background = '#c33';
  progress.style.display = 'block';
  
  const numTrials = 30;
  const allTrials = [];
  
  for(let trial = 0; trial < numTrials; trial++){
    // Check if trials were cancelled
    if(state.cancelTrials){
      break;
    }
    
    countSpan.textContent = trial + 1;
    
    // Run a single trial
    const trialHistory = runSingleTrial();
    allTrials.push(trialHistory);
    
    // Average all trials so far
    state.trialData = averageTrials(allTrials);
    
    // Update graph
    render();
    
    // Wait 0.5s before next trial
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  
  state.runningTrials = false;
  state.cancelTrials = false;
  btn.textContent = 'Run 30 Trials';
  btn.style.background = '#2a5';
};

function averageTrials(trials){
  if(trials.length === 0) return [];
  
  // Find the maximum time across all trials
  let maxTime = 0;
  trials.forEach(trial => {
    if(trial.length > 0){
      const lastTime = trial[trial.length - 1].time;
      if(lastTime > maxTime) maxTime = lastTime;
    }
  });
  
  // Create a unified time grid
  const timePoints = [];
  for(let t = 0; t <= maxTime; t += state.dt){
    timePoints.push(t);
  }
  
  // For each time point, average the remaining particles across all trials
  const averaged = timePoints.map(t => {
    let totalRemaining = 0;
    
    trials.forEach(trial => {
      // Find the remaining count at or just before time t
      let remaining = state.particleCount;
      for(let i = 0; i < trial.length; i++){
        if(trial[i].time > t) break;
        remaining = trial[i].remaining;
      }
      totalRemaining += remaining;
    });
    
    return {
      time: t,
      remaining: totalRemaining / trials.length
    };
  });
  
  return averaged;
}

document.getElementById('dtSlider').oninput=(e)=>{
  state.dt=parseFloat(e.target.value);
  document.getElementById('dtValue').textContent=state.dt.toFixed(1)+' s';
};
document.getElementById('particleSlider').oninput=(e)=>{
  state.particleCount=parseInt(e.target.value);
  document.getElementById('particleValue').textContent=state.particleCount;
  initParticles(); render();
};
document.getElementById('halfLifePreset').onchange=(e)=>{
  if(e.target.value!=='custom'){
    state.halfLife=parseFloat(e.target.value);
    document.getElementById('customHalfLife').value=state.halfLife;
  }
};
document.getElementById('customHalfLife').oninput=(e)=>{
  state.halfLife=parseFloat(e.target.value);
};
document.getElementById('speedPreset').onchange=(e)=>{
  state.speed=e.target.value;
};
document.getElementById('graphModeToggle').onchange=(e)=>{
  state.graphMode = e.target.checked ? 'histogram' : 'decay';
  const binControl = document.getElementById('binWidthControl');
  binControl.style.display = e.target.checked ? 'block' : 'none';
  render();
};
document.getElementById('binWidthSlider').oninput=(e)=>{
  state.binWidth = parseFloat(e.target.value);
  document.getElementById('binWidthValue').textContent = state.binWidth.toFixed(1) + ' s';
  render();
};
document.getElementById('logScale').onchange=(e)=>{
  state.logScale = e.target.checked;
  render();
};

particleCanvas.addEventListener('mousemove',(e)=>{
  const rect=particleCanvas.getBoundingClientRect();
  const x=e.clientX-rect.left,y=e.clientY-rect.top;
  const hit=particles.find(p=>Math.hypot(p.x-x,p.y-y)<p.r);
  if(hit){
    tooltip.style.display='block';
    tooltip.style.left=(e.clientX+10)+'px';
    tooltip.style.top=(e.clientY+10)+'px';
    tooltip.innerHTML=`Particle #${hit.id}<br>${hit.decayed?'Decayed':'Undecayed'}<br>Decay Time: ${hit.decayTime ?? '-'}<br>Last Roll: ${hit.lastRoll?.toFixed(2) ?? '-'}`;
  } else tooltip.style.display='none';
});

graphCanvas.addEventListener('mousemove',(e)=>{
const rect=graphCanvas.getBoundingClientRect();
const mouseX=e.clientX-rect.left;
const mouseY=e.clientY-rect.top;
const w=graphCanvas.width,h=graphCanvas.height;
  
// Scale mouse position to canvas coordinates
const scaleX = w / rect.width;
const scaleY = h / rect.height;
const x = mouseX * scaleX;
const y = mouseY * scaleY;
  
// Check if mouse is within graph bounds
if(x >= 40 && x <= w-20 && y >= 20 && y <= h-20){
  const dataSource = state.trialData || history;
  if(state.graphMode === 'decay' && dataSource.length >= 2){
    const maxT = dataSource[dataSource.length-1].time;
    const mouseTime = ((x-40)/(w-60)) * maxT;
    
    // Find closest history point
    let closestIdx = 0;
    let minDiff = Infinity;
    dataSource.forEach((pt,i)=>{
      const diff = Math.abs(pt.time - mouseTime);
      if(diff < minDiff){ minDiff = diff; closestIdx = i; }
    });
    
    const hoverData = dataSource[closestIdx];
    graphHoverTime = hoverData.time;
    
    const percent = ((hoverData.remaining / state.particleCount) * 100).toFixed(1);
    const theoretical = state.particleCount * Math.pow(0.5, hoverData.time/state.halfLife);
    
    tooltip.style.display='block';
    tooltip.style.left=(e.clientX+10)+'px';
    tooltip.style.top=(e.clientY+10)+'px';
    tooltip.innerHTML=`Time: ${hoverData.time.toFixed(1)} s<br>Remaining: ${hoverData.remaining}<br>Percent: ${percent}%<br>Theoretical: ${theoretical.toFixed(1)}`;
    
    render();
  } else if(state.graphMode === 'histogram' && simTime > 0){
    const maxT = simTime;
    const mouseTime = ((x-40)/(w-60)) * maxT;
    const binIndex = Math.floor(mouseTime / state.binWidth);
    
    // Count particles in this bin
    const decayTimes = particles.filter(p => p.decayed && p.decayTime !== null).map(p => p.decayTime);
    const binStart = binIndex * state.binWidth;
    const binEnd = (binIndex + 1) * state.binWidth;
    const count = decayTimes.filter(t => t >= binStart && t < binEnd).length;
    
    graphHoverTime = binStart + state.binWidth / 2;
    
    // Calculate theoretical
    const lambda = Math.LN2 / state.halfLife;
    const prob = Math.exp(-lambda * binStart) - Math.exp(-lambda * binEnd);
    const expectedCount = prob * state.particleCount;
    
    tooltip.style.display='block';
    tooltip.style.left=(e.clientX+10)+'px';
    tooltip.style.top=(e.clientY+10)+'px';
    tooltip.innerHTML=`Time Bin: ${binStart.toFixed(1)}-${binEnd.toFixed(1)} s<br>Decays: ${count}<br>Expected: ${expectedCount.toFixed(1)}`;
    
    render();
  }
  } else {
    if(graphHoverTime !== null){
      graphHoverTime = null;
      tooltip.style.display='none';
      render();
    }
  }
});

graphCanvas.addEventListener('mouseleave',()=>{
  if(graphHoverTime !== null){
    graphHoverTime = null;
    tooltip.style.display='none';
    render();
  }
});

resizeCanvases();
initParticles();
render();
requestAnimationFrame(loop);
