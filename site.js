{
const $ = id => document.getElementById(id);
const clock = m => String(Math.floor(m / 60) % 24).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');

// The example of the blocking screen
const start = [$('say').innerHTML, $('do').innerHTML];
const screens = {
  start: () => start,
  no: () => ['<h2>You closed the app</h2><p>Your Progress page counts this “Not now”.</p>',
    '<button class="btn" data-to="start">Try again</button>'],
  open: () => ['<h2 class="big">10 min</h2><p>Your apps are open. Nadrah can send you a message 1 minute before they lock.</p>',
    '<button class="btn" data-to="lock">Skip to the end of the 10 minutes</button>'],
  lock: () => { const d = new Date(); return ['<h2 class="big">1 hour</h2><p>Your apps are locked. You can open them again at ' + clock(d.getHours() * 60 + d.getMinutes() + 60) + '.</p>',
    '<button class="btn" data-to="start">Try again</button>']; }
};
$('do').addEventListener('click', e => {
  const b = e.target.closest('[data-to]');
  if (!b) return;
  [$('say').innerHTML, $('do').innerHTML] = screens[b.dataset.to]();
  $('do').querySelector('button').focus({ preventScroll: true });
});

// Open time and lock time
const names = { 30: '30 minutes', 60: '1 hour', 120: '2 hours' };
const draw = () => {
  const o = +document.querySelector('[name=o]:checked').value, l = +document.querySelector('[name=l]:checked').value;
  $('bo').style.flexGrow = o; $('bl').style.flexGrow = l;
  $('bl').textContent = 'Locked for ' + names[l];
  $('times').textContent = 'You open your apps at 20:00. They lock at ' + clock(1200 + o) + '. You can open them again at ' + clock(1200 + o + l) + '.';
};
document.querySelectorAll('.set input').forEach(i => i.addEventListener('change', draw));
draw();
}
