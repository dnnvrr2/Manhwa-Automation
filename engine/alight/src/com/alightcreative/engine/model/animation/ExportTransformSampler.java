package com.alightcreative.engine.model.animation;

/** Frame-start sampling for the ordinary root-scene export path (no retiming/animators). */
public final class ExportTransformSampler {
    private ExportTransformSampler() {}

    public static int frameStartMs(int frame, int fphs) {
        if (frame<0 || fphs<=0) throw new IllegalArgumentException("Invalid frame or frame rate");
        return Math.toIntExact(100000L*frame/fphs);
    }

    public static float[] location(KeyableTransform t, int frame, int fphs, int start, int end) {
        return sample(t.getLocation(),frame,fphs,start,end,Keyable.VEC3_INTERPOLATOR,true);
    }
    public static float rotation(KeyableTransform t, int frame, int fphs, int start, int end) {
        return sample(t.getRotation(),frame,fphs,start,end,Keyable.FLOAT_INTERPOLATOR,true);
    }
    public static float[] scale(KeyableTransform t, int frame, int fphs, int start, int end) {
        return sample(t.getScale(),frame,fphs,start,end,Keyable.VEC2_INTERPOLATOR,true);
    }
    public static float opacity(KeyableTransform t, int frame, int fphs, int start, int end) {
        return sample(t.getOpacity(),frame,fphs,start,end,Keyable.FLOAT_INTERPOLATOR,false);
    }

    public static <T> T sample(Keyable<T> track, int frame, int fphs, int start, int end,
                               Keyable.Interpolator<T> interpolate, boolean reverseFirst) {
        if (end<=start) throw new IllegalArgumentException("Element needs a positive duration");
        float u=FrameTimingHelper.fractionalTime(frameStartMs(frame,fphs),start,end);
        var keys=track.getKeyframes();
        if (!reverseFirst || keys.size()<2) return track.sample(u,interpolate);
        Keyframe<T> first=keys.get(0), next=null;
        for (Keyframe<T> key:keys) if (key.getTime()>first.getTime()) { next=key; break; }
        float delta=(100000/fphs)/(float)(end-start);
        if (next==null || delta<=0 || first.getTime() < -delta || first.getTime()>delta || u>=first.getTime()) return track.sample(u,interpolate);
        if (!next.getEasing().isLinear()) throw new UnsupportedOperationException("Nonlinear first-frame extrapolation is not implemented");
        float syntheticTime=first.getTime()-2*delta;
        T synthetic=interpolate.interpolate(first.getValue(),next.getValue(),syntheticTime/(next.getTime()-first.getTime()));
        if (u<=syntheticTime) return synthetic;
        return interpolate.interpolate(synthetic,first.getValue(),(u-syntheticTime)/(first.getTime()-syntheticTime));
    }
}
