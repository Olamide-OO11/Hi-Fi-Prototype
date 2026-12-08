console.log('discover.js loaded');

const discoverList = document.getElementById('discover-list');

const discoverStatus = document.getElementById('discover-status');
let discoverStatusTimeout;

function showDiscoverStatus(text) {
    clearTimeout(discoverStatusTimeout);
    discoverStatus.textContent = text;

    discoverStatusTimeout = setTimeout(function () {
        discoverStatus.textContent = '';
    }, 3000);
}


discoverRecipes.forEach(function (recipe) {
    const card = makeEl('article', 'recipe-card');


    const imageBox = makeEl('div', 'image-box');
    const image = document.createElement('img');
    image.src = recipe.image;
    image.alt = recipe.title;


    image.addEventListener('error', function () {
        image.classList.add('img-missing');
    });
    imageBox.appendChild(image);

    const metadata = makeEl('div', 'recipe-card__meta');

    const summary = makeEl('div', 'recipe-card__summary');
    summary.appendChild(makeEl('strong', 'recipe-card__title', recipe.title));
    summary.appendChild(makeEl('span', 'recipe-card__time', ` · ${recipe.minutes} min`));
    metadata.appendChild(summary);

    const saveButton = makeEl('button', 'recipe-card__save');
    saveButton.type = 'button';
    saveButton.setAttribute('aria-label', `Bookmark ${recipe.title}`);
    saveButton.setAttribute('aria-pressed', 'false');
    saveButton.appendChild(makeIcon('fa-regular fa-bookmark'));

    saveButton.addEventListener('click', function () {
        const isSaved = saveButton.getAttribute('aria-pressed') !== 'true';

        saveButton.setAttribute('aria-pressed', String(isSaved));
        saveButton.replaceChildren(
            makeIcon(isSaved ? 'fa-solid fa-bookmark' : 'fa-regular fa-bookmark')
        );

        showDiscoverStatus(isSaved
            ? 'Saved to Recipe Book'
            : 'Removed from Recipe Book');
    });

    metadata.appendChild(saveButton);

    card.appendChild(imageBox);
    card.appendChild(metadata);
    discoverList.appendChild(card);
});
