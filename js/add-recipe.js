const tabButtons = document.querySelectorAll('.tab');
const panelDetails = document.getElementById('panel-details');
const panelSteps = document.getElementById('panel-steps');
const stepsList = document.getElementById('steps-list');
const addStepBtn = document.getElementById('add-step-btn');
const saveBtn = document.getElementById('save-recipe');
const saveMessage = document.getElementById('save-message');
const modeSelect = document.getElementById('recipe-mode');
const modeHelp = document.getElementById('mode-help');
//new addition
const extraButton = document.getElementById('extra-button');

function showTab(name) {
    panelDetails.hidden = name !== 'details';
    panelSteps.hidden = name !== 'steps';

    tabButtons.forEach(function (button) {
        button.setAttribute('aria-pressed', button.dataset.tab === name);
    });
}

tabButtons.forEach(function (button) {
    button.addEventListener('click', function () {
        showTab(button.dataset.tab);
    });
});

function addStepCard() {
    const number = stepsList.children.length + 1;
    const card = makeEl('div', 'step-card');

    card.innerHTML = `
        <h2 class="step-heading">Step ${number}</h2>

        <label>
            <span class="guided-only">Step Name</span>
            <span class="timers-only" hidden>Timer Name</span>
            <input type="text" class="step-name" placeholder="Enter a name">
        </label>

        <label class="guided-only">Instruction
            <textarea class="step-instruction" placeholder="Enter instructions..."></textarea>
        </label>

        <div>
            Timer <span class="guided-only">(Optional)</span>
            <div class="timer-row">
                <input type="number" class="timer-hours" min="0" value="0"
                    aria-label="Timer hours"> hours :
                <input type="number" class="timer-minutes" min="0" max="59" value="0"
                    aria-label="Timer minutes"> min :
                <input type="number" class="timer-seconds" min="0" max="59" value="0"
                    aria-label="Timer seconds"> sec
            </div>
        </div>

        <label class="timers-only" hidden>Remind me after (minutes)
            <input type="number" class="step-start" min="0" value="0"
                aria-describedby="reminder-help-${number}">
            <small id="reminder-help-${number}">
                Minutes after you tap Start plan. Use 0 for a reminder straight away.
            </small>
        </label>

        <label class="guided-only">Extra Notes (optional)
            <textarea class="step-notes" placeholder="Enter notes..."></textarea>
        </label>
    `;

    stepsList.appendChild(card);
    updateModeFields();
}

function getRecipeMode() {
    return modeSelect.querySelector('input:checked').value;
}

function updateModeFields() {
    const isSimple = getRecipeMode() === 'timers';

    stepsList.querySelectorAll('.timers-only').forEach(function (field) {
        field.hidden = !isSimple;
    });

    stepsList.querySelectorAll('.guided-only').forEach(function (field) {
        field.hidden = isSimple;
    });
}


modeSelect.addEventListener('change', updateModeFields);
addStepBtn.addEventListener('click', addStepCard);
extraButton.addEventListener('click', function () {  //this line is the new addition
    alert('Custom button clicked!');
});
addStepCard();

function readNumber(card, selector) {
    return Number(card.querySelector(selector).value) || 0;
}

function timerDuration(timer) {
    return timer.hours * 3600 + timer.minutes * 60 + timer.seconds;
}

function collectSteps(isSimple) {
    const cards = Array.from(stepsList.querySelectorAll('.step-card'));

    const steps = cards.map(function (card) {
        return {
            name: card.querySelector('.step-name').value.trim(),
            instruction: isSimple ? '' : card.querySelector('.step-instruction').value.trim(),
            timer: {
                hours: readNumber(card, '.timer-hours'),
                minutes: readNumber(card, '.timer-minutes'),
                seconds: readNumber(card, '.timer-seconds')
            },
            startOffset: isSimple ? readNumber(card, '.step-start') : 0,
            notes: isSimple ? '' : card.querySelector('.step-notes').value.trim()
        };
    });

    return steps.filter(function (step) {
        if (isSimple) {
            return step.name !== '' || step.startOffset !== 0
                || Object.values(step.timer).some(function (value) {
                    return value !== 0;
                });
        }

        return step.name !== '' || step.instruction !== '';
    });
}

function showMessage(text, type) {
    saveMessage.className = type === 'success'
        ? 'status-popup'
        : 'message ' + type;

    saveMessage.textContent = text;
}

saveBtn.addEventListener('click', function () {
    const nameInput = document.getElementById('recipe-name');
    const title = nameInput.value.trim();

    if (title === '') {
        showTab('details');
        nameInput.focus();
        showMessage('Please enter a recipe name.', 'error');
        return;
    }

    const mode = getRecipeMode();
    const isSimple = mode === 'timers';
    const steps = collectSteps(isSimple);
    
    if (steps.length === 0) {
        showTab('steps');
        showMessage(
            'Please add at least one step.',
            'error'
        );
        return;
    }

    if (isSimple && (steps.length === 0 || steps.some(function (step) {
        return !step.name || timerDuration(step.timer) <= 0 || step.startOffset < 0
            || Object.values(step.timer).some(function (value) {
                return value < 0;
            });
    }))) {
        showTab('steps');
        showMessage(
            'Add at least one timer. Each timer needs a name, a positive duration and a reminder time of 0 or more.',
            'error'
        );
        return;
    }

    // Simple uses the planned finish given that each timer starts when ready
    const totalSeconds = steps.reduce(function (total, step) {
        const duration = timerDuration(step.timer);
        return isSimple
            ? Math.max(total, step.startOffset * 60 + duration)
            : total + duration;
    }, 0);

    const newRecipe = {
        id: Date.now().toString(),
        title: title,
        description: document.getElementById('recipe-description').value.trim(),
        servings: document.getElementById('recipe-servings').value.trim(),
        minutes: Math.ceil(totalSeconds / 60),
        mode: mode,
        image: null,
        favourite: false,
        lastOpened: null,
        steps: steps
    };

    const recipes = loadRecipes();
    recipes.push(newRecipe);
    saveRecipes(recipes);

    saveBtn.disabled = true;
    showMessage('Recipe saved!', 'success');

    setTimeout(function () {
        window.location.href = 'recipe-book.html';
    }, 1000);
});

// TODO: Use the edit query parameter to prefill and update an existing recipe
