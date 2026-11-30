package com.alightcreative.engine.account;

import java.util.Collections;
import java.util.EnumSet;
import java.util.Set;

/**
 * Clean-room helper computing bitwise OR capability masks matching
 * {@code com.alightcreative.account.Enc.R6(Iterable<LVbv/mW>)}.
 */
public class BenefitBitmask {

    /**
     * Encodes an iterable of Benefit values into a single 64-bit integer mask.
     */
    public static long computeBitmask(Iterable<Benefit> benefits) {
        if (benefits == null) return 0L;
        long mask = 0L;
        for (Benefit b : benefits) {
            if (b != null) {
                mask |= b.getMask();
            }
        }
        return mask;
    }

    /**
     * Checks if a given bitmask contains the specified Benefit.
     */
    public static boolean hasBenefit(long mask, Benefit benefit) {
        if (benefit == null) return false;
        return (mask & benefit.getMask()) != 0L;
    }

    /**
     * Decodes a 64-bit integer mask back into a Set of Benefit enum values.
     */
    public static Set<Benefit> extractBenefits(long mask) {
        if (mask == 0L) return Collections.emptySet();
        Set<Benefit> result = EnumSet.noneOf(Benefit.class);
        for (Benefit b : Benefit.values()) {
            if ((mask & b.getMask()) != 0L) {
                result.add(b);
            }
        }
        return Collections.unmodifiableSet(result);
    }
}
