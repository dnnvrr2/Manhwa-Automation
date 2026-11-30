package com.alightcreative.engine.render;

import com.alightcreative.engine.model.scene.Scene;
import com.alightcreative.engine.model.media.MediaItem;
import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.nio.file.*;
import java.net.URI;
import java.util.*;
import java.io.IOException;

/** Resolves project image aliases inside one explicit local asset folder; never fetches URLs. */
public final class LocalImageAssets {
    private final Path root;
    private final Map<String,String> aliases;
    private final Map<Path,BufferedImage> cache=new HashMap<>();
    private final Map<Path,Path> resolvedPaths=new HashMap<>();
    private long cachedPixels;
    public LocalImageAssets(Path folder) {
        this(folder,readAliases(folder));
    }
    public LocalImageAssets(Path folder,Map<String,String> aliases) {
        try { root=folder.toRealPath(); }
        catch (IOException e) { throw new IllegalArgumentException("Image asset folder does not exist",e); }
        if (!Files.isDirectory(root)) throw new IllegalArgumentException("Expected an image asset folder");
        this.aliases=Map.copyOf(aliases);
    }

    private static Map<String,String> readAliases(Path folder) {
        Path mapping=folder.resolve("media-map.tsv");
        if (!Files.exists(mapping)) return Map.of();
        try {
            if (!mapping.toRealPath().startsWith(folder.toRealPath()) || Files.size(mapping)>65536) throw new IllegalArgumentException("Invalid local image mapping file");
            Map<String,String> result=new LinkedHashMap<>();
            for (String line:Files.readAllLines(mapping,java.nio.charset.StandardCharsets.UTF_8)) {
                if (line.isBlank() || line.stripLeading().startsWith("#")) continue;
                String[] fields=line.split("\t",-1);
                if (fields.length!=2 || fields[0].isBlank() || fields[1].isBlank() || result.putIfAbsent(fields[0],fields[1])!=null) throw new IllegalArgumentException("Expected unique URI and filename pairs in media-map.tsv");
            }
            return result;
        } catch(IOException e) { throw new IllegalArgumentException("Cannot read media-map.tsv",e); }
    }

    public synchronized BufferedImage load(Scene scene,String reference) {
        if (reference==null || reference.isBlank()) throw new IllegalArgumentException("Missing image reference");
        String filename=aliases.get(reference);
        for (MediaItem item:scene.getMediaItems()) if (!aliases.containsKey(reference) && reference.equals(item.getUri()) && !item.getFilename().isBlank()) {
            if (filename!=null && !filename.equals(item.getFilename())) throw new IllegalArgumentException("Conflicting filenames for image reference");
            filename=item.getFilename();
        }
        try {
            Path candidate;
            if (filename!=null) candidate=root.resolve(filename);
            else if (reference.matches("^[A-Za-z]:[\\\\/].*")) candidate=Path.of(reference);
            else {
                URI uri=URI.create(reference.replace(" ","%20"));
                if (uri.getScheme()==null) candidate=root.resolve(uri.getPath());
                else if ("am-internal".equalsIgnoreCase(uri.getScheme())) {
                    if (uri.getPath()==null || uri.getPath().isBlank() || (uri.getAuthority()!=null && !uri.getAuthority().isBlank())) throw new IllegalArgumentException("Invalid internal image reference");
                    candidate=root.resolve(uri.getPath().replaceFirst("^/+",""));
                }
                else if ("file".equalsIgnoreCase(uri.getScheme())) candidate=Path.of(uri);
                else throw new UnsupportedOperationException("Image reference needs a local filename mapping");
            }
            candidate=candidate.toAbsolutePath().normalize();
            if (!candidate.startsWith(root)) throw new IllegalArgumentException("Image path leaves the asset folder");
            Path known=resolvedPaths.get(candidate);
            if (known!=null && cache.containsKey(known)) return cache.get(known);
            Path real=candidate.toRealPath();
            if (!real.startsWith(root)) throw new IllegalArgumentException("Image link leaves the asset folder");
            if (cache.containsKey(real)) { resolvedPaths.put(candidate,real); return cache.get(real); }
            BufferedImage image=read(real);
            long pixels=(long)image.getWidth()*image.getHeight();
            if (cachedPixels+pixels>64_000_000L) throw new IllegalArgumentException("Image cache exceeds the reference renderer's pixel limit");
            cache.put(real,image); resolvedPaths.put(candidate,real); cachedPixels+=pixels;
            return image;
        } catch (IOException e) { throw new IllegalArgumentException("Unable to read a local image asset: "+e.getMessage(),e); }
    }

    private BufferedImage read(Path path) throws IOException {
        try (var input=ImageIO.createImageInputStream(path.toFile())) {
            if (input==null) throw new IOException("Image input is unavailable");
            var readers=ImageIO.getImageReaders(input);
            if (!readers.hasNext()) throw new IOException("Unsupported or corrupt image");
            var reader=readers.next();
            try {
                if (!Set.of("png","jpeg","jpg","bmp").contains(reader.getFormatName().toLowerCase(Locale.ROOT))) throw new IOException("Only static PNG, JPEG and BMP images are supported");
                reader.setInput(input,true,true);
                int width=reader.getWidth(0),height=reader.getHeight(0);
                if (width<=0 || height<=0 || (long)width*height>33_177_600L) throw new IOException("Image dimensions exceed the reference renderer limit");
                BufferedImage image=reader.read(0);
                if (image==null) throw new IOException("Image decoding failed");
                return image;
            } finally { reader.dispose(); }
        }
    }
}
