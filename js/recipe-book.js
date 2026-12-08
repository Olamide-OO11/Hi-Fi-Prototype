
const bookList   = document.getElementById('book-list');
const filterTabs = document.querySelectorAll('.tab');
const recipeStatus = document.getElementById('recipe-status');



let recipes = loadRecipes();    
let currentFilter = 'all';      
let recipeStatusTimeout;




function getVisibleRecipes() {
    if (currentFilter === 'favourites') {
        return recipes.filter(function (recipe) { return recipe.favourite; });
    }
    if (currentFilter === 'recents') {
        return recipes
            .filter(function (recipe) { return recipe.lastOpened; })        //lastOpened (not null, which is false)
            .sort(function (a, b) { return b.lastOpened - a.lastOpened; }); // newest first
    }
    return recipes;
}



// empty tab
function emptyText() {
    if (currentFilter === 'favourites') return 'No favourites yet. Tap the heart on a recipe to favourite it';
    if (currentFilter === 'recents')    return 'Nothing here yet. Recipes you start cooking will appear here.';
    return 'No recipes yet. Add one from the Add Recipe tab.';
}


/* Build recipe card*/
function buildCard(recipe) {

    const card = makeEl('article', 'book-card');

    
    const imageBox = makeEl('div', 'book-card__img');
    if (recipe.image) {
        const image = document.createElement('img');
        image.src = recipe.image;
        image.alt = '';                                  
        image.addEventListener('error', function () { image.classList.add('img-missing'); });
        imageBox.appendChild(image);
    }

    

      
    const main = makeEl('div', 'book-card__main');
    const head = makeEl('div', 'book-card__head');
    head.appendChild(makeEl('span', '', recipe.title));

    
    const heart = makeEl('button', 'heart-btn');
    heart.type = 'button';
    heart.setAttribute('aria-label', 'Favourite ' + recipe.title);
    heart.setAttribute('aria-pressed', recipe.favourite);
    heart.appendChild(makeIcon(recipe.favourite ? 'fa-solid fa-heart' : 'fa-regular fa-heart'));
    heart.addEventListener('click', function () {
        recipe.favourite = !recipe.favourite;            
        saveRecipes(recipes);
        renderList();
    });
    head.appendChild(heart);

    // Details box
    const details = makeEl('div', 'recipe-details');
    details.hidden = true;
    if (recipe.description) details.appendChild(makeEl('p', '', recipe.description));
   
    const stepList = makeEl('ol');  
    recipe.steps.forEach(function (step) {
        let text = step.name || 'Untitled step';
        if (formatTimer(step.timer)) text += ' (' + formatTimer(step.timer) + ')';
        stepList.appendChild(makeEl('li', '', text));
    });
    details.appendChild(stepList);

    // start cooking
    const start = makeEl('a', 'book-action');
    start.href = 'cooking.html?id=' + encodeURIComponent(recipe.id);
    start.appendChild(makeEl('span', '', 'Start Cooking'));
    start.appendChild(makeIcon('fa-solid fa-play'));
    start.addEventListener('click', function () {
        recipe.lastOpened = Date.now();                  
        saveRecipes(recipes);                            
    });

    // view recipe details
    const view = makeEl('button', 'book-action');
    view.type = 'button';
    view.appendChild(makeEl('span', '', 'View recipe details'));
    view.appendChild(makeIcon('fa-solid fa-list'));
    view.addEventListener('click', function () {
        details.hidden = !details.hidden;
    });

    // edit recipe
    const edit = makeEl('a', 'book-action');
    edit.href = 'add-recipe.html?edit=' + encodeURIComponent(recipe.id);
    edit.appendChild(makeEl('span', '', 'Edit Recipe'));
    edit.appendChild(makeIcon('fa-regular fa-pen-to-square'));

    // remove recipe
    const deleteButton = makeEl('button', 'book-action');
    deleteButton.type = 'button';
    deleteButton.appendChild(makeEl('span', '', 'Delete Recipe'));
    deleteButton.appendChild(makeIcon('fa-regular fa-trash-can'));

    deleteButton.addEventListener('click', function () {
        const dialog = document.getElementById('delete-dialog');
        const prompt = document.getElementById('delete-prompt');

        prompt.textContent = `Delete “${recipe.title}” from your Recipe Book?`;
        dialog.returnValue = 'cancel';

        dialog.addEventListener('close', function () {
            if (dialog.returnValue !== 'delete') return;

            recipes = loadRecipes().filter(function (savedRecipe) {
                return savedRecipe.id !== recipe.id;
            });

            saveRecipes(recipes);
            renderList();

            clearTimeout(recipeStatusTimeout);
            recipeStatus.textContent = 'Recipe deleted';

            recipeStatusTimeout = setTimeout(function () {
                recipeStatus.textContent = '';
            }, 3000);
        }, { once: true });

        dialog.showModal();
    });


    const moreOptions = makeEl('details', 'book-card__menu');

    const moreButton = makeEl('summary', 'book-card__more');
    moreButton.setAttribute('aria-label', `More options for ${recipe.title}`);
    moreButton.appendChild(makeIcon('fa-solid fa-ellipsis'));

    const menuItems = makeEl('div', 'book-card__menu-items');
    menuItems.appendChild(edit);
    menuItems.appendChild(deleteButton);

    moreOptions.appendChild(moreButton);
    moreOptions.appendChild(menuItems);

    head.appendChild(moreOptions);

    const actions = makeEl('div', 'book-actions');
    actions.appendChild(start);
    actions.appendChild(view);

    main.appendChild(head);
    main.appendChild(actions);

    const tags = makeEl('div', 'book-card__tags');
    const modeLabel = recipe.mode === 'timers' ? 'Simple' : 'Guided';
    tags.appendChild(makeEl('span', 'recipe-mode-tag', modeLabel));

    const minutes = recipe.minutes ?? 0;
    if (minutes > 0) {
        tags.appendChild(makeEl('span', 'recipe-mode-tag', `~ ${minutes} min`));
    }

    const footer = makeEl('div', 'book-card__footer');
    footer.appendChild(tags);
    footer.appendChild(heart);

    card.appendChild(imageBox);
    card.appendChild(main);
    card.appendChild(footer);
    card.appendChild(details);
    return card;

    
}


/* render list */
function renderList() {
    bookList.innerHTML = '';                             

    const visible = getVisibleRecipes();

    if (visible.length === 0) {
        bookList.appendChild(makeEl('p', 'empty-message', emptyText()));
        return;
    }

    visible.forEach(function (recipe) {
        bookList.appendChild(buildCard(recipe));
    });
}


   


/* filter tabs  */
filterTabs.forEach(function (tab) {
    tab.addEventListener('click', function () {
        currentFilter = tab.dataset.filter;              
        filterTabs.forEach(function (other) {
            other.setAttribute('aria-pressed', other === tab);
        });
        renderList();
    });
});

// First draw when the page loads
renderList();
