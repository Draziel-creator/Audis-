package com.audis.universite;

import android.content.Context;
import android.os.Build;
import android.os.Bundle;
import android.util.AttributeSet;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputConnection;
import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.core.view.inputmethod.EditorInfoCompat;
import androidx.core.view.inputmethod.InputConnectionCompat;
import androidx.core.view.inputmethod.InputContentInfoCompat;
import com.getcapacitor.CapacitorWebView;

public class AudisWebView extends CapacitorWebView {

    public static final String[] ACCEPTED_MIME_TYPES = new String[] {
        "image/gif",
        "image/webp",
        "image/png",
        "image/jpeg",
        "image/*"
    };

    public interface MediaCommitListener {
        void onMediaCommitted(@NonNull InputContentInfoCompat inputContentInfo, @NonNull String mimeType);
    }

    @Nullable
    private MediaCommitListener mediaCommitListener;

    public AudisWebView(Context context, AttributeSet attrs) {
        super(context, attrs);
    }

    public void setMediaCommitListener(@Nullable MediaCommitListener listener) {
        this.mediaCommitListener = listener;
    }

    @Override
    public InputConnection onCreateInputConnection(EditorInfo outAttrs) {
        InputConnection base = super.onCreateInputConnection(outAttrs);
        if (outAttrs != null) {
            // Expose GIF & image MIME types directly on EditorInfo so Android keyboards (Gboard, Samsung, SwiftKey) enable the GIF button
            EditorInfoCompat.setContentMimeTypes(outAttrs, ACCEPTED_MIME_TYPES);
        }
        if (base == null) {
            return null;
        }
        return InputConnectionCompat.createWrapper(
            base,
            outAttrs,
            new InputConnectionCompat.OnCommitContentListener() {
                @Override
                public boolean onCommitContent(
                    @NonNull InputContentInfoCompat inputContentInfo,
                    int flags,
                    @Nullable Bundle opts
                ) {
                    if (
                        Build.VERSION.SDK_INT >= Build.VERSION_CODES.N_MR1 &&
                        (flags & InputConnectionCompat.INPUT_CONTENT_GRANT_READ_URI_PERMISSION) != 0
                    ) {
                        try {
                            inputContentInfo.requestPermission();
                        } catch (Exception e) {
                            return false;
                        }
                    }

                    String mime = "image/gif";
                    if (
                        inputContentInfo.getDescription() != null &&
                        inputContentInfo.getDescription().getMimeTypeCount() > 0
                    ) {
                        String candidate = inputContentInfo.getDescription().getMimeType(0);
                        if (candidate != null && !candidate.trim().isEmpty()) {
                            mime = candidate;
                        }
                    }

                    if (mediaCommitListener != null) {
                        mediaCommitListener.onMediaCommitted(inputContentInfo, mime);
                        return true;
                    }
                    return false;
                }
            }
        );
    }
}
