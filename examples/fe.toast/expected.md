# Expected behavior

Each control pushes its own notification: **Queue export** in the info tone, **Save draft** in the success tone, **Check bundle budget** in the warning tone and **Delete draft** in the danger tone. Clicking **Save draft** twice queues two independent notifications in the polite region; dismissing one leaves the other until its own 4.5-second deadline. **Delete draft** is announced in the assertive region. **Request review** uses `durationMs: 0`, so it stays until it is dismissed.
