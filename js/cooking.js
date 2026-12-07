const params = new URLSearchParams(window.location.search);
const recipeId = params.get('id');

const recipe = loadRecipes().find(function (item) {
    return item.id === recipeId;
});
const settings = loadSettings();
const mode = recipe ? (recipe.mode || 'steps') : 'steps';

const cookBody = document.getElementById('cook-body');
const cookTitle = document.getElementById('cook-title');
const alertBanner = document.getElementById('alert-banner');
const completeScreen = document.getElementById('complete-screen');
const muteBtn = document.getElementById('mute-btn');

const timers = [];
const alertQueue = [];

let currentStep = 0;
let masterStart = null;
let tickId = null;
let activeAlert = null;
let alarmId = null;
let allDoneSince = null;
let voiceOn = false;
let recognition = null;
let finished = false;
let focusKey = null;
let muted = false;

function pad(number) {
    return String(number).padStart(2, '0');
}

function formatClock(totalSeconds, withHours) {
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;

    if (withHours) {
        return pad(hours) + ':' + pad(minutes) + ':' + pad(seconds);
    }

    return Math.floor(totalSeconds / 60) + ':' + pad(seconds);
}

function formatOffset(minutes) {
    return pad(Math.floor(minutes / 60)) + ':' + pad(minutes % 60);
}

function secondsOf(timer) {
    if (!timer) return 0;

    return (timer.hours || 0) * 3600
        + (timer.minutes || 0) * 60
        + (timer.seconds || 0);
}

/* Timer state */

function buildTimers() {
    recipe.steps.forEach(function (step, index) {
        const total = secondsOf(step.timer);
        if (total <= 0) return;

        timers.push({
            id: 't' + index,
            stepIndex: index,
            name: step.name || 'Untitled step',
            total: total,
            remaining: total,
            endTime: null,
            status: 'idle',
            startOffset: Number(step.startOffset) || 0
        });
    });
}

function getRemaining(timer) {
    if (timer.status === 'running') {
        return Math.max(0, Math.ceil((timer.endTime - Date.now()) / 1000));
    }

    if (timer.status === 'done') return 0;
    return timer.remaining;
}

function startTimer(timer) {
    if (mode === 'timers' && !['ready', 'paused'].includes(timer.status)) return;

    const seconds = timer.status === 'done' ? timer.total : timer.remaining;
    timer.remaining = seconds;
    timer.endTime = Date.now() + seconds * 1000;
    timer.status = 'running';

    if (activeAlert?.kind === 'ready' && activeAlert.timer === timer) {
        dismissAlert();
    }
}

function pauseTimer(timer) {
    timer.remaining = getRemaining(timer);
    timer.endTime = null;
    timer.status = 'paused';
}

function resetTimer(timer) {
    timer.remaining = timer.total;
    timer.endTime = null;

    const isDue = mode === 'timers' && masterStart !== null
        && Date.now() - masterStart >= timer.startOffset * 60_000;

    timer.status = isDue ? 'ready' : 'idle';
}

function adjustTimer(timer, deltaSeconds) {
    if (timer.status === 'done') return;

    if (timer.status === 'running') {
        timer.endTime += deltaSeconds * 1000;
    } else {
        timer.remaining = Math.max(0, timer.remaining + deltaSeconds);
    }
}

/* Screen rendering */

function actionButton(className, action, id, label, content) {
    const button = makeEl('button', className);
    button.type = 'button';
    button.dataset.action = action;
    if (id) button.dataset.id = id;
    button.setAttribute('aria-label', label);
    button.appendChild(content);
    return button;
}

function buildTimerCard(timer) {
    const isDone = timer.status === 'done';
    const card = makeEl('article', isDone ? 'timer-card timer-card--done' : 'timer-card');
    const row = makeEl('div', 'timer-row-main');
    const info = makeEl('div', 'timer-info');

    const label = isDone && mode === 'steps' ? timer.name + ' - Complete' : timer.name;
    info.appendChild(makeEl('span', 'timer-name', label));

    const time = makeEl('span', 'timer-time', formatClock(getRemaining(timer), mode === 'timers'));
    time.dataset.time = timer.id;
    info.appendChild(time);
    row.appendChild(info);

    const controls = makeEl('div', 'timer-controls');

    if (mode === 'steps') {
        const adjust = makeEl('div', 'adjust');
        adjust.appendChild(actionButton(
            'icon-btn', 'plus', timer.id, 'Add one minute', makeEl('span', '', '+')
        ));
        adjust.appendChild(makeEl('span', '', '1 min'));
        adjust.appendChild(actionButton(
            'icon-btn', 'minus', timer.id, 'Take one minute off', makeEl('span', '', '-')
        ));
        controls.appendChild(adjust);
    }

    controls.appendChild(actionButton(
        'icon-btn', 'reset', timer.id, 'Reset timer', makeIcon('fa-solid fa-rotate-right')
    ));

    const running = timer.status === 'running';
    const toggle = actionButton(
        'icon-btn',
        'toggle',
        timer.id,
        running ? 'Pause ' + timer.name : 'Start ' + timer.name,
        makeIcon(running ? 'fa-solid fa-pause' : 'fa-solid fa-play')
    );

    // The user dismisses this timer's banner before tapping its Play button.
    const hasReadyBanner = activeAlert?.kind === 'ready'
        && activeAlert.timer === timer;

    toggle.disabled = mode === 'timers'
        && (['idle', 'done'].includes(timer.status) || hasReadyBanner);

    controls.appendChild(toggle);
    row.appendChild(controls);
    card.appendChild(row);

    if (mode === 'timers') {
        const meta = makeEl('div', 'timer-meta');

        if (timer.status === 'idle') {
            const text = timer.startOffset === 0
                ? 'Ready when the plan starts'
                : 'Reminder at ' + formatOffset(timer.startOffset) + ' into the plan';

            meta.appendChild(makeEl('span', '', text));
        } else if (timer.status === 'ready') {
            meta.appendChild(makeEl('span', '', 'Ready to start'));
        }

        card.appendChild(meta);
    }

    return card;
}

function voiceHint(text) {
    return voiceOn ? makeEl('p', 'voice-hint', text) : null;
}

function renderSteps() {
    const step = recipe.steps[currentStep];
    const total = recipe.steps.length;

    const progress = makeEl('div', 'progress');
    progress.setAttribute('role', 'progressbar');
    progress.setAttribute('aria-label', 'Recipe progress');
    progress.setAttribute('aria-valuemin', '1');
    progress.setAttribute('aria-valuemax', String(total));
    progress.setAttribute('aria-valuenow', String(currentStep + 1));

    for (let index = 0; index < total; index++) {
        const className = index <= currentStep ? 'progress-seg is-done' : 'progress-seg';
        progress.appendChild(makeEl('span', className));
    }

    cookBody.appendChild(progress);

    const text = makeEl('section', 'step-text');
    text.appendChild(makeEl('h2', '', step.name || 'Untitled step'));
    text.appendChild(makeEl('p', '', step.instruction));
    if (step.notes) text.appendChild(makeEl('p', 'step-notes', step.notes));
    cookBody.appendChild(text);

    const isLast = currentStep === total - 1;
    const nav = makeEl('div', 'step-nav');
    const prev = actionButton(
        'round-btn', 'prev', null, 'Previous step', makeIcon('fa-solid fa-chevron-left')
    );
    prev.disabled = currentStep === 0;
    nav.appendChild(prev);
    nav.appendChild(makeEl('span', '', 'Step ' + (currentStep + 1) + ' of ' + total));
    nav.appendChild(actionButton(
        'round-btn',
        'next',
        null,
        isLast ? 'Finish meal' : 'Next step',
        makeIcon(isLast ? 'fa-solid fa-check' : 'fa-solid fa-chevron-right')
    ));
    cookBody.appendChild(nav);

    const nextHint = voiceHint(isLast ? "Say 'Next' to finish the meal" : "Say 'Next' to go to the next step");
    if (nextHint) cookBody.appendChild(nextHint);

    const section = makeEl('section', 'timers-section');
    section.appendChild(makeEl('h2', '', 'Timers'));

    const playHint = voiceHint("Say 'Play' to play the current step's timer");
    if (playHint) section.appendChild(playHint);

    const current = timers.filter(function (timer) {
        return timer.stepIndex === currentStep && timer.status !== 'done';
    });

    const otherActive = timers.filter(function (timer) {
        return timer.stepIndex !== currentStep
            && (timer.status === 'running' || timer.status === 'paused');
    });

    const completed = timers.filter(function (timer) {
        return timer.status === 'done';
    });

    const visible = [...current, ...otherActive, ...completed];

    if (visible.length === 0) {
        section.appendChild(makeEl('p', 'cook-note', 'No timers active.'));
    }

    visible.forEach(function (timer) {
        section.appendChild(buildTimerCard(timer));
    });
    cookBody.appendChild(section);
}

function renderTimersMode() {
    const active = timers.filter(function (timer) {
        return timer.status !== 'done';
    }).sort(function (first, second) {
        return first.startOffset - second.startOffset;
    });

    const completed = timers.filter(function (timer) {
        return timer.status === 'done';
    });

    const planHeader = makeEl('section', 'simple-plan-header');

    const head = makeEl('div', 'active-head');
    head.appendChild(makeEl('h2', '', 'Active Tasks'));

    const clock = makeEl('span', 'master-clock', '00:00:00');
    clock.dataset.master = 'true';
    head.appendChild(clock);

    planHeader.appendChild(head);

    if (masterStart === null && timers.length > 0) {
        planHeader.appendChild(actionButton(
            'btn-primary',
            'start-plan',
            null,
            'Start plan',
            makeEl('span', '', 'Start plan')
        ));
    }

    const hint = voiceHint(
        'When a reminder appears, say “Play” to start that timer or “Dismiss” to start it later.'
    );

    if (hint) planHeader.appendChild(hint);

    cookBody.appendChild(planHeader);

    const activeList = makeEl('div', 'tasks');

    if (timers.length === 0) {
        activeList.appendChild(makeEl(
            'p', 'cook-note', 'This recipe has no timers. Add a timer to a step to use this view.'
        ));
    } else if (active.length === 0) {
        activeList.appendChild(makeEl('p', 'cook-note', 'All Tasks Complete!'));
    }

    active.forEach(function (timer) {
        activeList.appendChild(buildTimerCard(timer));
    });
    cookBody.appendChild(activeList);

    const doneList = makeEl('div', 'tasks');
    doneList.appendChild(makeEl('h2', 'tasks-heading', 'Completed Tasks'));

    if (completed.length === 0) {
        doneList.appendChild(makeEl('p', 'cook-note', 'No tasks complete.'));
    }

    completed.forEach(function (timer) {
        doneList.appendChild(buildTimerCard(timer));
    });
    cookBody.appendChild(doneList);

    updateDisplays();
}

function render() {
    cookBody.innerHTML = '';

    if (recipe.steps.length === 0) {
        cookBody.appendChild(makeEl('p', 'cook-note', 'This recipe has no steps yet.'));
        return;
    }

    if (mode === 'timers') renderTimersMode();
    else renderSteps();

    restoreFocus();
}

function restoreFocus() {
    if (!focusKey) return;

    const [action, id] = focusKey.split('|');
    let selector = 'button[data-action="' + action + '"]';
    if (id) selector += '[data-id="' + id + '"]';

    const button = cookBody.querySelector(selector);
    if (button && !button.disabled) button.focus();
}

function updateDisplays() {
    cookBody.querySelectorAll('[data-time]').forEach(function (span) {
        const timer = timers.find(function (item) {
            return item.id === span.dataset.time;
        });

        if (timer) {
            span.textContent = formatClock(getRemaining(timer), mode === 'timers');
        }
    });

    const clock = cookBody.querySelector('[data-master]');

    if (clock) {
        const elapsed = masterStart === null ? 0 : Math.floor((Date.now() - masterStart) / 1000);
        clock.textContent = formatClock(elapsed, true);
    }
}

/* Buttons */

cookBody.addEventListener('click', function (event) {
    const button = event.target.closest('button[data-action]');
    if (!button || button.disabled) return;

    prepareAudio();

    const action = button.dataset.action;
    focusKey = action + '|' + (button.dataset.id || '');

    if (action === 'start-plan' && masterStart === null) {
        masterStart = Date.now();
        render();
        tick();
        cookBody.querySelector('button[data-action="toggle"]:enabled')?.focus();
        return;
    }

    const timer = timers.find(function (item) {
        return item.id === button.dataset.id;
    });

    if (action === 'next') {
        goNext();
    } else if (action === 'prev') {
        goBack();
    } else if (timer) {
        if (action === 'toggle') {
            if (timer.status === 'running') pauseTimer(timer);
            else startTimer(timer);
        } else if (action === 'reset') {
            resetTimer(timer);
        } else if (action === 'plus') {
            adjustTimer(timer, 60);
        } else if (action === 'minus') {
            adjustTimer(timer, -60);
        }
    }

    render();
});

function goNext() {
    if (currentStep < recipe.steps.length - 1) currentStep++;
    else finishMeal();
}

function goBack() {
    if (currentStep > 0) currentStep--;
}

/* Plan reminders and timer completion */

function tick() {
    let changed = false;

    if (mode === 'timers' && masterStart !== null) {
        const elapsedSeconds = (Date.now() - masterStart) / 1000;

        timers.forEach(function (timer) {
            if (timer.status === 'idle' && elapsedSeconds >= timer.startOffset * 60) {
                timer.status = 'ready';
                raiseAlert(timer, 'ready');
                changed = true;
            }
        });
    }

    timers.forEach(function (timer) {
        if (timer.status === 'running' && getRemaining(timer) <= 0) {
            timer.status = 'done';
            timer.remaining = 0;
            timer.endTime = null;
            raiseAlert(timer);
            changed = true;
        }
    });

    if (changed) render();
    else updateDisplays();

    checkAllDone();
}

function checkAllDone() {
    if (finished || mode !== 'timers' || timers.length === 0) return;

    const everyDone = timers.every(function (timer) {
        return timer.status === 'done';
    });
    const quiet = activeAlert === null && alertQueue.length === 0;

    if (everyDone && quiet) {
        if (allDoneSince === null) allDoneSince = Date.now();
        else if (Date.now() - allDoneSince > 2500) finishMeal();
    } else {
        allDoneSince = null;
    }
}

/* Alerts and sound */

function raiseAlert(timer, kind = 'done') {
    alertQueue.push({ timer, kind });
    if (activeAlert === null) showNextAlert();
}

function showNextAlert() {
    stopAlarm();

    // Skip queued reminders for timers the user has already started.
    while (alertQueue[0]?.kind === 'ready' && alertQueue[0].timer.status !== 'ready') {
        alertQueue.shift();
    }

    activeAlert = alertQueue.shift() ?? null;
    alertBanner.hidden = activeAlert === null;
    if (activeAlert === null) return;

    const { timer, kind } = activeAlert;
    const message = kind === 'ready'
        ? timer.name + ' is ready to start'
        : timer.name + ' - Timer Done';

    let hint = voiceOn ? 'Tap or say “Dismiss”.' : 'Tap to dismiss.';

    if (kind === 'ready') {
        hint = voiceOn
            ? 'Say “Play” to start. Tap or say “Dismiss” to leave it ready.'
            : 'Tap to dismiss, then press Play on the timer.';
    }

    alertBanner.innerHTML = '';
    alertBanner.appendChild(makeEl('span', '', message));
    alertBanner.appendChild(makeEl('small', '', hint));

    if (kind === 'ready') {
        if (settings.alert !== 'quiet') sound(2);
    } else {
        startAlarm();
    }
}

function dismissAlert() {
    if (activeAlert !== null) showNextAlert();
}

alertBanner.addEventListener('click', function () {
    prepareAudio();
    dismissAlert();
    render();
});

function sound(times) {
    if (!muted) playBeep(times);
}

function updateMuteButton() {
    muteBtn.innerHTML = '';
    muteBtn.appendChild(makeIcon(muted ? 'fa-solid fa-volume-xmark' : 'fa-solid fa-volume-high'));
    muteBtn.setAttribute('aria-pressed', muted);
    muteBtn.setAttribute('aria-label', muted ? 'Unmute sounds' : 'Mute sounds');
}

muteBtn.addEventListener('click', function () {
    prepareAudio();
    muted = !muted;
    updateMuteButton();
});

updateMuteButton();

function startAlarm() {
    if (settings.alert === 'quiet') return;

    if (settings.alert === 'medium') {
        sound(2);
        return;
    }

    function loudBurst() {
        sound(3);
        if (navigator.vibrate) navigator.vibrate([300, 150, 300]);
    }

    loudBurst();
    alarmId = setInterval(loudBurst, 2500);
}

function stopAlarm() {
    if (alarmId !== null) {
        clearInterval(alarmId);
        alarmId = null;
    }

    if (navigator.vibrate) navigator.vibrate(0);
}

/* Voice commands */

function setupVoice() {
    const Recogniser = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!settings.voice || !Recogniser) return;

    recognition = new Recogniser();
    recognition.continuous = true;
    recognition.lang = 'en-GB';

    recognition.onresult = function (event) {
        const latest = event.results[event.results.length - 1];
        handleVoice(latest[0].transcript.toLowerCase());
    };

    recognition.onend = function () {
        if (voiceOn && !finished) {
            try {
                recognition.start();
            } catch (error) {
                // The browser may already be restarting recognition.
            }
        }
    };

    recognition.onerror = function (event) {
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
            voiceOn = false;
            render();
        }
    };

    try {
        recognition.start();
        voiceOn = true;
    } catch (error) {
        voiceOn = false;
    }
}

function handleVoice(phrase) {
    if (finished) return;

    const command = phrase.trim().replace(/[.!?]+$/, '').trim();

    if (command.includes('dismiss')) {
        dismissAlert();
    } else if (mode === 'steps') {
        const current = timers.find(function (timer) {
            return timer.stepIndex === currentStep;
        });

        if (command.includes('next')) {
            goNext();
        } else if (command.includes('back') || command.includes('previous')) {
            goBack();
        } else if (command.includes('play') || command.includes('start')) {
            if (current && current.status !== 'running') startTimer(current);
        } else if (command.includes('pause') || command.includes('stop')) {
            if (current && current.status === 'running') pauseTimer(current);
        }
    } else if (mode === 'timers' && command === 'play' && activeAlert?.kind === 'ready') {
        startTimer(activeAlert.timer);
    }

    render();
}

/* Meal complete and page setup */

function finishMeal() {
    finished = true;
    clearInterval(tickId);
    stopAlarm();
    alertBanner.hidden = true;

    if (recognition) {
        try {
            recognition.stop();
        } catch (error) {
            // Recognition may already have stopped.
        }
    }

    completeScreen.hidden = false;

    if (!muted && settings.alert !== 'quiet') playCelebration();
    document.getElementById('return-link').focus();
}

document.getElementById('replay-btn').addEventListener('click', function () {
    window.location.reload();
});

function keepScreenAwake() {
    if ('wakeLock' in navigator) {
        navigator.wakeLock.request('screen').catch(function () {
            // Cooking can continue if the browser declines the request.
        });
    }
}

if (!recipe) {
    cookBody.appendChild(makeEl('p', 'cook-note', 'Recipe not found. Go back to the Recipe Book.'));
} else {
    cookTitle.textContent = recipe.title;
    buildTimers();
    setupVoice();
    keepScreenAwake();
    render();
    tickId = setInterval(tick, 250);
}