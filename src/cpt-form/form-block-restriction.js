(function() {
    const { select, subscribe, dispatch } = wp.data;

    // Wait for the editor to be ready
    wp.domReady(function() {
        let isProcessing = false;

        // Subscribe to block changes
        const unsubscribe = subscribe(function() {
            if (isProcessing) return;

            const blocks = select('core/block-editor').getBlocks();
            const fooormBlocks = blocks.filter(block => block.name === 'craftforms/form');

            // If no craftforms/form blocks exist, add one
            if (fooormBlocks.length === 0) {
                isProcessing = true;
                const newBlock = wp.blocks.createBlock('craftforms/form');
                dispatch('core/block-editor').insertBlocks([newBlock], 0);
                isProcessing = false;
                return;
            }

            // Check for multiple craftforms/form blocks and remove duplicates
            if (fooormBlocks.length > 1) {
                isProcessing = true;

                // Remove duplicate craftforms/form blocks (keep only the first one)
                const duplicateFormBlocks = fooormBlocks.slice(1); // Keep first, remove rest
                const blocksToRemove = duplicateFormBlocks.map(block => block.clientId);

                if (blocksToRemove.length > 0) {
                    dispatch('core/block-editor').removeBlocks(blocksToRemove);
                }

                isProcessing = false;
                return;
            }

            // Safety net: the form must be the only top-level block. Sweep any stray
            // top-level block into the form so it is actually rendered and processed.
            // This catches blocks that arrive by paste, patterns, or legacy content
            // saved before this enforcement existed.
            const formBlock = fooormBlocks[0];
            const formClientId = formBlock.clientId;

            // Refinement: don't auto-dirty a form just by opening it. Only migrate
            // strays once the user has actually started editing (post already dirty).
            // Old forms opened and left alone stay untouched on disk; the moment the
            // user edits anything, their strays are pulled into the form.
            const coreEditor = select('core/editor');
            if (!coreEditor || !coreEditor.isEditedPostDirty()) {
                return;
            }

            // Refinement: preserve position. Split strays by where they sit relative to
            // the form so a block that was above the form lands at the top of the form,
            // and a block that was below lands at the bottom — order preserved.
            const formIndex = blocks.indexOf(formBlock);
            const beforeIds = [];
            const afterIds = [];
            blocks.forEach(function(block, index) {
                if (block.clientId === formClientId) return;
                (index < formIndex ? beforeIds : afterIds).push(block.clientId);
            });

            if (beforeIds.length > 0 || afterIds.length > 0) {
                isProcessing = true;

                const moveBlocksToPosition = dispatch('core/block-editor').moveBlocksToPosition;

                // Blocks that were above the form → prepend, preserving their order.
                if (beforeIds.length > 0) {
                    moveBlocksToPosition(beforeIds, '', formClientId, 0);
                }

                // Blocks that were below the form → append, preserving their order.
                // Re-read the current child count so the prepend above is accounted for.
                if (afterIds.length > 0) {
                    const currentCount = select('core/block-editor')
                        .getBlockOrder(formClientId).length;
                    moveBlocksToPosition(afterIds, '', formClientId, currentCount);
                }

                isProcessing = false;
            }
        });

        // Duplicate prevention is handled by the subscribe callback above
        // No additional filters needed - prevents recursion issues
    });
})();