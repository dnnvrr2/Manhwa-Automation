package com.alightcreative.engine.render;

import java.awt.Shape;
import java.awt.geom.Path2D;
import java.awt.geom.Rectangle2D;

/** Local paths and defaults from the packaged circle/rectangle shape definitions. */
public final class BasicShapePaths {
    private BasicShapePaths() {}
    public static Shape create(String type,float x,float y,float radius) {
        if (!Float.isFinite(x) || !Float.isFinite(y) || !Float.isFinite(radius) || x<0 || y<0 || radius<0) throw new IllegalArgumentException("Invalid basic shape dimensions");
        if (".rect".equals(type)) return new Rectangle2D.Float(-x,-y,2*x,2*y);
        Path2D.Float p=new Path2D.Float();
        if (".circle".equals(type)) {
            float cx=x*0.551915024494f, cy=y*0.551915024494f;
            p.moveTo(0,-y); p.curveTo(cx,-y,x,-cy,x,0); p.curveTo(x,cy,cx,y,0,y);
            p.curveTo(-cx,y,-x,cy,-x,0); p.curveTo(-x,-cy,-cx,-y,0,-y); p.closePath();
            return p;
        }
        if (!".roundrect".equals(type)) throw new UnsupportedOperationException("Unsupported shape identifier "+type);
        float r=Math.min(radius,Math.min(x,y)), k=r*0.552228474f;
        p.moveTo(-x+r,-y); p.lineTo(x-r,-y); p.curveTo(x-r+k,-y,x,-y+r-k,x,-y+r);
        p.lineTo(x,y-r); p.curveTo(x,y-r+k,x-r+k,y,x-r,y);
        p.lineTo(-x+r,y); p.curveTo(-x+r-k,y,-x,y-r+k,-x,y-r);
        p.lineTo(-x,-y+r); p.curveTo(-x,-y+r-k,-x+r-k,-y,-x+r,-y); p.closePath();
        return p;
    }
}
